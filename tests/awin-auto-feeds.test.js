import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectAutoAwinFeeds, withAwinColumns, autoDisplayName, awinDisplayName, awinProgramId } from '../scripts/lib/awin-auto-feeds.js';

const row = (o) => ({ 'Feed ID': o.fid, 'Advertiser ID': o.aid, 'Advertiser Name': o.name, Language: o.lang || 'fr',
  'Membership Status': o.m || 'joined', Vertical: o.v || 'Retail', 'No of products': String(o.n ?? 100),
  URL: `https://productdata.awin.com/datafeed/download/apikey/K/language/fr/fid/${o.fid}/columns/aw_deep_link,product_name/format/csv/compression/gzip/` });

test('nommage : vendeurs splittés partagés, suffixe FR retiré pour les ajouts auto', () => {
  assert.equal(awinDisplayName('Rue du Commerce A'), 'Rue du Commerce');
  assert.equal(awinDisplayName('Foot Store 2'), 'Footstore');
  assert.equal(awinProgramId('Rue du Commerce'), 'awin_rue_du_commerce');
  assert.equal(autoDisplayName('Autodoc FR'), 'Autodoc');
  assert.equal(autoDisplayName('Bodycross (FR)'), 'Bodycross');
  assert.equal(autoDisplayName('ETAM - affiliation FR'), 'ETAM - affiliation');
});

test('colonnes : EAN forcé, remplacement ou insertion avant /format/', () => {
  const u = withAwinColumns(row({ fid: 1 }).URL);
  assert.match(u, /\/columns\/[^/]*\bean\b[^/]*\/format\/csv/);
  assert.doesNotMatch(u, /columns\/aw_deep_link,product_name\//);
  assert.match(withAwinColumns('https://productdata.awin.com/datafeed/download/apikey/K/fid/2/format/csv/'), /\/columns\/.*\/format\/csv\/$/);
  assert.equal(withAwinColumns('https://example.com/flux.csv'), 'https://example.com/flux.csv');
});

test('sélection : rejoints FR ajoutés, déjà configurés (par fid ou nom) jamais doublés', () => {
  const rows = [
    row({ fid: 10, aid: 'A1', name: 'Autodoc FR', n: 117000 }),
    row({ fid: 11, aid: 'A1', name: 'Autodoc FR', n: 50 }),                 // 2e flux du même annonceur
    row({ fid: 20, aid: 'A2', name: 'Foot Store FR', n: 221000 }),           // configuré via fid 21
    row({ fid: 21, aid: 'A2', name: 'Foot Store FR', n: 5000 }),
    row({ fid: 30, aid: 'A3', name: 'Rue du Commerce FR', n: 9 }),           // configuré par nom
    row({ fid: 40, aid: 'A4', name: 'Pas rejoint', m: 'notjoined' }),
    row({ fid: 50, aid: 'A5', name: 'Holidu FR', v: 'Travel', n: 444000 }),
    row({ fid: 60, aid: 'A6', name: 'Shop DE', lang: 'de' }),
    row({ fid: 70, aid: 'A7', name: 'Vide', n: 0 }),
    row({ fid: 80, aid: 'A8', name: 'Fermé FR' }),
  ];
  const configured = [
    { name: 'Foot Store 2', url: 'https://productdata.awin.com/datafeed/download/apikey/K/fid/21/format/csv/' },
    { name: 'Rue du Commerce A', url: 'https://productdata.awin.com/datafeed/download/apikey/K/fid/999/format/csv/' },
  ];
  const out = selectAutoAwinFeeds(rows, configured, { isClosed: id => id === 'awin_ferm_' });
  assert.deepEqual(out.map(f => [f.name, f.feedId]), [['Autodoc', '10']]);
  assert.ok(out[0].auto);
  assert.match(out[0].url, /\bean\b/);
  assert.equal(selectAutoAwinFeeds(rows, configured, { max: 0 }).length, 0);
});

import { repairAwinFeeds } from '../scripts/lib/awin-auto-feeds.js';

test('réparation : flux expiré remplacé par le flux actuel du même annonceur', () => {
  const rows = [
    row({ fid: 500, aid: 'G', name: 'Geekbuying FR', n: 3000 }),
    row({ fid: 600, aid: 'M', name: 'MEMORYPUR', n: 20 }),
    row({ fid: 700, aid: 'Q', name: 'Quitté FR', m: 'notjoined' }),
    row({ fid: 1, aid: 'OK', name: 'Valide', n: 10 }),
  ];
  const feeds = [
    { name: 'Geekbuying', url: 'https://productdata.awin.com/datafeed/download/apikey/K/fid/111/format/csv/' },
    { name: 'MEMORYPUR FR', url: 'https://productdata.awin.com/datafeed/download/apikey/K/fid/222/format/csv/' },
    { name: 'Quitté FR', url: 'https://productdata.awin.com/datafeed/download/apikey/K/fid/333/format/csv/' },
    { name: 'Valide', url: 'https://productdata.awin.com/datafeed/download/apikey/K/fid/1/format/csv/' },
    { name: 'Rue du Commerce A', url: 'https://productdata.awin.com/datafeed/download/apikey/K/fid/444/format/csv/' },
    { name: 'Rue du Commerce C', url: 'https://productdata.awin.com/datafeed/download/apikey/K/fid/445/format/csv/' },
  ];
  const r = repairAwinFeeds(rows, feeds);
  assert.deepEqual(r.repaired, ['Geekbuying', 'MEMORYPUR FR']);
  assert.deepEqual(r.stale, ['Quitté FR', 'Rue du Commerce A', 'Rue du Commerce C']);
  assert.match(r.feeds[0].url, /\/fid\/500\/columns\/.*\bean\b/);
  assert.equal(r.feeds[0].name, 'Geekbuying');            // même nom donc même program_id
  assert.equal(r.feeds[3].url, feeds[3].url);              // flux valide inchangé
  // Après réparation, MEMORYPUR n'est plus ajouté une 2e fois en automatique.
  assert.deepEqual(selectAutoAwinFeeds(rows, r.feeds).map(f => f.name), []);
});

test('doublon : « MEMORYPUR FR » configuré bloque l’ajout auto de « MEMORYPUR » même si son flux est mort', () => {
  const rows = [row({ fid: 600, aid: 'M', name: 'MEMORYPUR', n: 20 })];
  const feeds = [{ name: 'MEMORYPUR FR', url: 'https://productdata.awin.com/datafeed/download/apikey/K/fid/222/format/csv/' }];
  assert.deepEqual(selectAutoAwinFeeds(rows, feeds), []);
});
