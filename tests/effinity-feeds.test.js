import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileEffinityFeeds, loadEffinityFeedList } from '../scripts/lib/effinity-feeds.js';

const live = (nom, code, extra = {}) => ({ id_lien: '1', nomprogramme: nom, code, type: 'csv', ...extra });

test('Effinity : URL valide inchangée, expirée réparée, programme disparu signalé, accepté ajouté', () => {
  const rows = [
    live('Norauto FR', 'https://feeds.effiliation.com/norauto-v2.csv'),
    live('Speedway', 'https://feeds.effiliation.com/speedway.csv'),
    live('Nouveau Marchand', 'https://feeds.effiliation.com/nouveau.csv'),
    live('Fini', 'https://feeds.effiliation.com/fini.csv', { date_fin: '2020-01-01' }),
    live('Sans URL', 'pas une url'),
  ];
  const feeds = [
    { name: 'Speedway', url: 'https://feeds.effiliation.com/speedway.csv', category: 'auto-moto' },
    { name: 'Norauto', url: 'https://feeds.effiliation.com/norauto-old.csv', category: 'auto-moto' },
    { name: 'Roues et Roulettes', url: 'https://feeds.effiliation.com/rr.csv' },
    { name: 'Fini', url: 'https://feeds.effiliation.com/fini-old.csv' },
  ];
  const r = reconcileEffinityFeeds(rows, feeds);
  assert.deepEqual(r.repaired, ['Norauto']);
  assert.deepEqual(r.gone, ['Roues et Roulettes', 'Fini']);
  assert.deepEqual(r.added, ['Nouveau Marchand']);
  const norauto = r.feeds.find(f => f.name === 'Norauto');
  assert.equal(norauto.url, 'https://feeds.effiliation.com/norauto-v2.csv');
  assert.equal(norauto.category, 'auto-moto');               // nom et catégorie conservés
  assert.equal(r.feeds.filter(f => /norauto/i.test(f.name)).length, 1); // pas de doublon « Norauto FR »
  assert.equal(r.feeds[0].url, feeds[0].url);
});

test('Effinity : 429 réessayé une fois, erreur sans la clé', async () => {
  let calls = 0;
  const fake = async () => { calls++; return calls === 1 ? new Response('', { status: 429 }) : new Response(JSON.stringify({ productfeeds: [live('A', 'https://x/a.csv')] })); };
  assert.equal((await loadEffinityFeedList('k', fake)).length, 1);
  await assert.rejects(loadEffinityFeedList('cle-secrete', async () => new Response('', { status: 403 })), e => !e.message.includes('cle-secrete'));
});
