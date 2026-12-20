import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAwinProgrammes, parseCjAdvertisers, isFrenchCj, scoreAdvertiser,
  normalizeMerchantName, applicationText, renderReport, matchCategories,
} from '../scripts/lib/veille-annonceurs.js';

const awinData = [
  { id: 101, name: 'Boulanger', primarySector: 'Electronics', primaryRegion: { countryCode: 'FR', name: 'France' }, displayUrl: 'https://www.boulanger.com', status: 'Active' },
  { id: 102, name: 'Banque Exemple', primarySector: 'Finance & Insurance', primaryRegion: { countryCode: 'FR' }, displayUrl: 'https://banque.fr', status: 'Active' },
  { id: 103, name: 'Zooplus FR', primarySector: 'Pets', primaryRegion: { countryCode: 'FR' }, displayUrl: 'https://www.zooplus.fr', status: 'Active' },
  { name: 'sans id' },
];

const cjXml = `<?xml version="1.0" encoding="UTF-8"?>
<cj-api><advertisers total-matched="3" records-returned="3" page-number="1">
<advertiser><advertiser-id>5001</advertiser-id><account-status>Active</account-status><seven-day-epc>0.05</seven-day-epc><three-month-epc>0.24</three-month-epc><language>fr</language><advertiser-name>Jouets &amp; Co</advertiser-name><program-url>https://www.jouetsco.fr</program-url><relationship-status>notjoined</relationship-status><primary-category><parent>Family</parent><child>Toys</child></primary-category></advertiser>
<advertiser><advertiser-id>5002</advertiser-id><account-status>Active</account-status><three-month-epc>N/A</three-month-epc><language>en</language><advertiser-name>US Shoes</advertiser-name><program-url>https://usshoes.com</program-url><primary-category><parent>Clothing/Apparel</parent><child>Shoes</child></primary-category></advertiser>
<advertiser><advertiser-id>5003</advertiser-id><account-status>Deactive</account-status><language>fr</language><advertiser-name>Ancien</advertiser-name><program-url>https://ancien.fr</program-url></advertiser>
</advertisers></cj-api>`;

test('Awin : programmes lus, lignes invalides ignorées, lien de candidature construit', () => {
  const list = parseAwinProgrammes(awinData, '2855063');
  assert.equal(list.length, 3);
  assert.deepEqual([list[0].id, list[0].country, list[0].sector], ['101', 'FR', 'Electronics']);
  assert.equal(list[0].joinUrl, 'https://ui.awin.com/awin/affiliate/2855063/merchant-profile/101');
  assert.throws(() => parseAwinProgrammes({ error: 'x' }, '1'));
});

test('CJ : XML lu, entités décodées, EPC non numérique ignoré', () => {
  const { total, returned, advertisers } = parseCjAdvertisers(cjXml);
  assert.deepEqual([total, returned, advertisers.length], [3, 3, 3]);
  assert.equal(advertisers[0].name, 'Jouets & Co');
  assert.equal(advertisers[0].sector, 'Family / Toys');
  assert.equal(advertisers[0].epc, 0.24);
  assert.equal(advertisers[1].epc, null);
  assert.deepEqual(advertisers.filter(isFrenchCj).map(a => a.id), ['5001', '5003']);
  assert.throws(() => parseCjAdvertisers('<cj-api><error-message>Not authorized</error-message></cj-api>'), /Not authorized/);
});

test('note : catégorie HiFind en France bien notée, finance et inactifs à zéro', () => {
  const [boulanger, banque, zooplus] = parseAwinProgrammes(awinData, '1');
  assert.ok(scoreAdvertiser(boulanger).score >= 70);
  assert.ok(scoreAdvertiser(zooplus).categories.includes('Animalerie'));
  assert.equal(scoreAdvertiser(banque).score, 0);
  const cj = parseCjAdvertisers(cjXml).advertisers;
  assert.ok(scoreAdvertiser(cj[0]).score >= 80);
  assert.equal(scoreAdvertiser(cj[2]).score, 0);
});

test('note : marchand déjà présent via un autre réseau pénalisé', () => {
  const [boulanger] = parseAwinProgrammes(awinData, '1');
  const known = new Set([normalizeMerchantName('Boulanger FR')]);
  assert.ok(scoreAdvertiser(boulanger, known).score < scoreAdvertiser(boulanger).score);
  assert.equal(normalizeMerchantName('Rue du Commerce FR'), normalizeMerchantName('RueDuCommerce'));
});

test('catégories : accents et majuscules ignorés', () => {
  assert.deepEqual(matchCategories('BEAUTÉ & Parfums'), ['Beauté & Santé']);
});

test('candidature et rapport : contenu attendu, pas de tableau cassé', () => {
  const [boulanger] = parseAwinProgrammes(awinData, '1');
  const s = scoreAdvertiser(boulanger);
  const text = applicationText(boulanger, s.categories);
  assert.match(text, /hifind\.fr/);
  assert.match(text, /Boulanger/);
  const md = renderReport({ date: '2026-12-19', candidates: [{ ...boulanger, name: 'A|B', ...s }], stats: { awin: 3, cj: 2, new: 1, errors: [] } });
  assert.match(md, /A\/B/);
  assert.match(md, /Candidatures prêtes/);
  assert.match(renderReport({ date: 'd', candidates: [], stats: { awin: null, cj: 0, new: 0 } }), /Aucun nouvel annonceur/);
});

import { validGtin, eanSummary, feedLabel } from '../scripts/lib/veille-annonceurs.js';
import { enrichAwin, enrichCj } from '../scripts/veille-annonceurs.js';

test('EAN : clé de contrôle vérifiée, codes vides ou faux rejetés', () => {
  assert.equal(validGtin('4006381333931'), '4006381333931');
  assert.equal(validGtin('4006381333932'), null);
  assert.equal(validGtin('0000000000000'), null);
  assert.equal(validGtin(''), null);
  assert.deepEqual(eanSummary(['4006381333931', '', 'abc', '4006381333931']), { sampled: 4, valid: 2, ratio: 0.5 });
});

test('note : flux avec EAN récompensé, flux sans EAN plafonné', () => {
  const [boulanger] = parseAwinProgrammes(awinData, '1');
  const base = scoreAdvertiser(boulanger).score;
  const good = scoreAdvertiser({ ...boulanger, feed: { softJoin: true, products: 900, sampled: 300, valid: 290, ratio: 290 / 300 } });
  assert.ok(good.score > base);
  assert.ok(good.reasons.some(r => r.includes('sans candidature')));
  assert.ok(scoreAdvertiser({ ...boulanger, feed: { sampled: 300, valid: 3, ratio: 0.01 } }).score <= 20);
  assert.equal(feedLabel(undefined), 'non vérifié');
  assert.equal(feedLabel({ products: 900, sampled: 10, ratio: 0.9 }), '900 produits, 90 % EAN');
});

test('Awin : flux soft membership lu par ID, autres marqués « après inscription »', async () => {
  const list = parseAwinProgrammes(awinData, '1').slice(0, 1).concat({ network: 'awin', id: '999', name: 'Inconnu' });
  const rows = [
    { 'Advertiser ID': '101', 'Advertiser Name': 'Boulanger', Language: 'fr', 'No of products': '1200', URL: 'https://productdata.awin.com/x' },
    { 'Advertiser ID': '101', 'Advertiser Name': 'Boulanger', Language: 'en', 'No of products': '5000', URL: 'https://productdata.awin.com/en' },
  ];
  const seen = [];
  await enrichAwin(list, { AWIN_API_KEY: 'k' }, {
    loadList: async () => rows,
    stream: async (url, { onRecord }) => { seen.push(url); for (const e of ['4006381333931', '4006381333931', '']) if (onRecord({ ean: e }) === false) break; },
  });
  assert.deepEqual(seen, ['https://productdata.awin.com/x']);
  assert.equal(list[0].feed.softJoin, true);
  assert.equal(list[0].feed.products, 1200);
  assert.equal(list[0].feed.valid, 2);
  assert.equal(list[1].feed.note, 'flux visible après inscription');
});

test('CJ : partnerStatus refusé -> nouvel essai sans, puis mesure des GTIN', async () => {
  const bodies = [];
  const fake = async (url, opts) => {
    const q = JSON.parse(opts.body).query; bodies.push(q);
    if (q.includes('partnerStatus')) return new Response(JSON.stringify({ errors: [{ message: 'Unknown argument "partnerStatus"' }] }));
    if (q.includes('"7"')) return new Response(JSON.stringify({ data: { products: { totalCount: 0, resultList: [] } } }));
    return new Response(JSON.stringify({ data: { products: { totalCount: 450, resultList: [{ gtin: '4006381333931' }, { gtin: '' }] } } }));
  };
  const list = [{ network: 'cj', id: '5001', name: 'A' }, { network: 'cj', id: '7', name: 'B' }];
  await enrichCj(list, { CJ_TOKEN: 't', CJ_PUBLISHER_ID: '1' }, fake);
  assert.equal(bodies.filter(b => b.includes('partnerStatus')).length, 1); // essayé une seule fois
  assert.deepEqual([list[0].feed.products, list[0].feed.valid, list[0].feed.sampled], [450, 1, 2]);
  assert.equal(list[1].feed.note, 'aucun produit visible avant inscription');
});

test('rapport : section « sans candidature » séparée des candidatures', () => {
  const [boulanger, , zooplus] = parseAwinProgrammes(awinData, '1');
  const soft = { ...boulanger, feed: { softJoin: true, products: 1200, sampled: 300, valid: 290, ratio: 0.97 } };
  const md = renderReport({ date: 'd', stats: { awin: 3, cj: 0, new: 2 }, candidates: [
    { ...soft, ...scoreAdvertiser(soft) }, { ...zooplus, ...scoreAdvertiser(zooplus) }] });
  assert.match(md, /Flux utilisables sans candidature[\s\S]*Boulanger/);
  assert.match(md, /Candidatures prêtes[\s\S]*Zooplus/);
  assert.doesNotMatch(md.split('Candidatures prêtes')[1], /Boulanger/);
});

import { loadMemory, splitNew, saveMemory } from '../scripts/veille-annonceurs.js';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('mémoire fichier : premier passage, puis seuls les nouveaux', async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'veille-')), 'sous-dossier', 'seen.json');
  const a = { network: 'cj', id: '1' }, b = { network: 'awin', id: '1' }, c = { network: 'cj', id: '2' };
  let mem = await loadMemory(file);
  let r = splitNew(mem, [a, b]);
  assert.equal(r.firstRun, true);
  assert.equal(r.fresh.length, 2);
  await saveMemory(file, mem, r.fresh);
  mem = await loadMemory(file);
  r = splitNew(mem, [a, b, c]);
  assert.equal(r.firstRun, false);
  assert.deepEqual(r.fresh, [c]); // même ID sur deux réseaux : distingués
});

import { pendingIntegrations, renderIntegrations } from '../scripts/lib/veille-annonceurs.js';
import { fetchCjJoinedFeeds } from '../scripts/veille-annonceurs.js';
import { cjFeedKey } from '../scripts/lib/cj-links.js';

test('à brancher : rejoints non configurés repérés, configurés ignorés, sans lien tracké listés', () => {
  const p = pendingIntegrations({
    awinRows: [
      { 'Advertiser ID': '1', 'Advertiser Name': 'Maison Neuve', 'Membership Status': 'joined', Language: 'fr', 'No of products': '900', URL: 'u' },
      { 'Advertiser ID': '1', 'Advertiser Name': 'Maison Neuve', 'Membership Status': 'joined', Language: 'fr', 'No of products': '1200', URL: 'u2' },
      { 'Advertiser ID': '2', 'Advertiser Name': 'Rue du Commerce FR', 'Membership Status': 'joined', Language: 'fr', 'No of products': '5', URL: 'u' },
      { 'Advertiser ID': '3', 'Advertiser Name': 'Pas rejoint', 'Membership Status': 'notjoined', Language: 'fr', 'No of products': '5', URL: 'u' },
    ],
    awinFeeds: [{ name: 'Rue du Commerce' }],
    cjJoined: [
      { advertiserId: '7814519', advertiserName: 'Castorama', productCount: 1700000, language: 'fr' },
      { advertiserId: '4912189', advertiserName: 'Notino', productCount: 8000, language: 'fr' },
      { advertiserId: '9', advertiserName: 'US only', productCount: 10, language: 'en' },
    ],
    cjFeeds: [{ name: 'Notino', advertiserId: '4912189' }, { name: 'Skechers FR', advertiserId: '55' }],
    cjLinks: { notino: { domain: 'x', linkId: '1' } }, cjKey: cjFeedKey,
  });
  assert.deepEqual(p.awin.map(a => [a.name, a.count]), [['Maison Neuve', 1200]]);
  assert.deepEqual(p.cj.map(a => a.id), ['7814519']);
  assert.deepEqual(p.untracked, [{ name: 'Skechers FR', id: '55', key: 'skechers_fr' }]);
  const md = renderIntegrations(p);
  assert.match(md, /"advertiserId":"7814519"/);
  assert.match(md, /sans lien tracké/);
  assert.doesNotMatch(md, /\bu2\b/); // jamais d'adresse de flux (elle contient la clé)
  assert.equal(renderIntegrations({ awin: [], cj: [], untracked: [] }), '');
});

test('CJ productFeeds : liste lue, erreur GraphQL remontée', async () => {
  const ok = async () => new Response(JSON.stringify({ data: { productFeeds: { resultList: [{ advertiserId: '1' }] } } }));
  assert.deepEqual(await fetchCjJoinedFeeds({ CJ_TOKEN: 't', CJ_PUBLISHER_ID: '1' }, ok), [{ advertiserId: '1' }]);
  const ko = async () => new Response(JSON.stringify({ errors: [{ message: 'Not authorized' }] }));
  await assert.rejects(fetchCjJoinedFeeds({ CJ_TOKEN: 't', CJ_PUBLISHER_ID: '1' }, ko), /Not authorized/);
  assert.deepEqual(await fetchCjJoinedFeeds({}, ok), []);
});

import { fetchAwin } from '../scripts/veille-annonceurs.js';

test('Awin : AWIN_API_KEY essayé d’abord, AWIN_OAUTH_TOKEN en secours, jeton jamais dans l’erreur', async () => {
  const seen = [];
  const fake = async url => {
    const token = new URL(url).searchParams.get('accessToken'); seen.push(token);
    if (token === 'bon') return new Response(JSON.stringify([{ id: 5, name: 'X', primaryRegion: { countryCode: 'FR' } }]));
    return new Response('no', { status: 401 });
  };
  assert.equal((await fetchAwin({ AWIN_API_KEY: 'bon', AWIN_OAUTH_TOKEN: 'vieux' }, fake)).length, 1);
  assert.deepEqual(seen, ['bon']);
  seen.length = 0;
  assert.equal((await fetchAwin({ AWIN_API_KEY: 'faux', AWIN_OAUTH_TOKEN: 'bon' }, fake)).length, 1);
  assert.deepEqual(seen, ['faux', 'bon']);
  await assert.rejects(fetchAwin({ AWIN_API_KEY: 'secret-123' }, fake), e => /HTTP 401/.test(e.message) && !e.message.includes('secret-123'));
});
