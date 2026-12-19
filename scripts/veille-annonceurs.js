// scripts/veille-annonceurs.js
//
// Veille quotidienne des annonceurs Awin et CJ auxquels HiFind n'est pas
// encore inscrit. Pour chaque NOUVEL annonceur pertinent, le rapport
// donne une note, la raison, le lien vers la page de candidature et un
// texte de candidature prêt à coller.
//
// Le script ne postule jamais tout seul : la candidature se fait dans
// l'interface de chaque réseau, par un humain (CGU des réseaux).
//
// Variables (mêmes secrets que sync.yml / discover-feeds.yml) :
//   AWIN_OAUTH_TOKEN (ou à défaut AWIN_API_KEY), AWIN_PUBLISHER_ID
//   CJ_TOKEN, CJ_PUBLISHER_ID
//   NEON_URL            mémoire des annonceurs déjà vus (facultatif)
//   GITHUB_TOKEN, GITHUB_REPOSITORY   ouverture d'une issue (facultatif)
//   VEILLE_MIN_SCORE (défaut 50), VEILLE_MAX_RESULTS (défaut 15)

import { writeFile, appendFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import {
  parseAwinProgrammes, parseCjAdvertisers, isFrenchCj, scoreAdvertiser,
  normalizeMerchantName, renderReport, eanSummary, eanFromFeedRow, awinFeedAdvertiser,
} from './lib/veille-annonceurs.js';
import { loadAwinFeedList } from './lib/awin-feed-list.js';
import { streamFeed } from './lib/stream-feed.js';

const TIMEOUT_MS = 30000;
const CJ_PAGE_SIZE = 100;
const CJ_MAX_PAGES = 60;
const EAN_SAMPLE = 300;      // produits lus par flux pour mesurer les EAN
const MAX_FEED_CHECKS = 30; // flux examinés au maximum par passage
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchAwin(env) {
  const token = env.AWIN_OAUTH_TOKEN || env.AWIN_API_KEY;
  const publisherId = env.AWIN_PUBLISHER_ID || '2855063';
  if (!token) throw new Error('Awin : AWIN_OAUTH_TOKEN manquant');
  const url = `https://api.awin.com/publishers/${publisherId}/programmes?relationship=notjoined&countryCode=FR`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) { await res.body?.cancel(); throw new Error(`Awin : HTTP ${res.status} (jeton API Awin à vérifier sur ui.awin.com/awin-api)`); }
  return parseAwinProgrammes(await res.json(), publisherId);
}

async function fetchCj(env) {
  const token = env.CJ_TOKEN, cid = env.CJ_PUBLISHER_ID;
  if (!token || !cid) throw new Error('CJ : CJ_TOKEN ou CJ_PUBLISHER_ID manquant');
  const all = [];
  for (let page = 1; page <= CJ_MAX_PAGES; page++) {
    const url = `https://advertiser-lookup.api.cj.com/v2/advertiser-lookup?requestor-cid=${cid}&advertiser-ids=notjoined&records-per-page=${CJ_PAGE_SIZE}&page-number=${page}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 429) { await res.body?.cancel(); await sleep(30000); page--; continue; }
    if (!res.ok) { await res.body?.cancel(); throw new Error(`CJ : HTTP ${res.status} (le jeton doit peut-être être régénéré)`); }
    const { total, returned, advertisers } = parseCjAdvertisers(await res.text());
    all.push(...advertisers);
    if (returned < CJ_PAGE_SIZE || all.length >= total) break;
    await sleep(2500); // limite de débit de l'API CJ
  }
  return all.filter(isFrenchCj);
}

// ---------------------- Vérification des flux / EAN ----------------------
// Awin : la liste de flux contient aussi les annonceurs « soft membership »
// (auto-acceptation) dont le flux est lisible avant inscription.
export async function enrichAwin(candidates, env, deps = {}) {
  const list = candidates.filter(a => a.network === 'awin');
  if (!list.length) return;
  let rows;
  try {
    rows = await (deps.loadList || loadAwinFeedList)({ apiKey: env.AWIN_API_KEY, feeds: JSON.parse(env.AWIN_FEEDS || '[]') });
  } catch (e) {
    for (const a of list) a.feed = { note: 'liste de flux Awin indisponible' };
    return;
  }
  const byId = new Map(), byName = new Map();
  for (const r of rows.map(awinFeedAdvertiser)) {
    if (!r.url || !['fr', 'french', 'français', 'francais'].includes(r.language)) continue;
    const keep = (m, k) => { if (k && (!m.has(k) || m.get(k).count < r.count)) m.set(k, r); };
    keep(byId, r.advertiserId); keep(byName, normalizeMerchantName(r.name));
  }
  for (const a of list) {
    const feed = byId.get(a.id) || byName.get(normalizeMerchantName(a.name));
    if (!feed) { a.feed = { note: 'flux visible après inscription' }; continue; }
    const values = [];
    try {
      await (deps.stream || streamFeed)(feed.url, {
        label: a.name, retries: 1, timeoutMs: TIMEOUT_MS, streamMs: 60000,
        onRecord: rec => { values.push(eanFromFeedRow(rec)); return values.length < EAN_SAMPLE; },
      });
      a.feed = { softJoin: true, products: feed.count, ...eanSummary(values) };
    } catch {
      a.feed = { softJoin: true, products: feed.count, note: 'flux visible mais illisible' };
    }
  }
}

// CJ : catalogue interrogé par annonceur, comme scripts/refresh-cj-offers.js.
// Si CJ refuse pour un annonceur non rejoint, le rapport l'indique.
export async function enrichCj(candidates, env, fetchImpl = fetch) {
  const list = candidates.filter(a => a.network === 'cj');
  if (!list.length || !env.CJ_TOKEN || !env.CJ_PUBLISHER_ID) return;
  const ask = async (id, withStatus) => {
    const query = `{ products(companyId: ${JSON.stringify(String(env.CJ_PUBLISHER_ID))}, partnerIds: [${JSON.stringify(String(id))}]${withStatus ? ', partnerStatus: NOT_JOINED' : ''}, limit: 100) { totalCount resultList { ... on Shopping { gtin } } } }`;
    const res = await fetchImpl('https://ads.api.cj.com/query', {
      method: 'POST', headers: { Authorization: 'Bearer ' + env.CJ_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }), signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) { await res.body?.cancel(); return { error: 'HTTP ' + res.status }; }
    const data = await res.json();
    if (data.errors?.length) return { error: String(data.errors[0].message || 'erreur GraphQL') };
    return { products: data.data?.products };
  };
  let statusSupported = true;
  for (const a of list) {
    try {
      let r = await ask(a.id, statusSupported);
      if (r.error && statusSupported && /partnerStatus/i.test(r.error)) { statusSupported = false; r = await ask(a.id, false); }
      const items = r.products?.resultList || [];
      if (r.error) a.feed = { note: 'catalogue non consultable avant inscription' };
      else if (!items.length) a.feed = { note: 'aucun produit visible avant inscription' };
      else a.feed = { products: Number(r.products.totalCount) || items.length, ...eanSummary(items.map(p => p.gtin || '')) };
    } catch { a.feed = { note: 'catalogue CJ indisponible' }; }
    await sleep(1000);
  }
}

// Noms déjà présents dans les flux configurés (tous réseaux confondus).
function knownMerchantNames(env) {
  const names = new Set();
  for (const key of ['AWIN_FEEDS', 'CJ_FEEDS', 'EFFINITY_FEEDS', 'AFFILAE_FEEDS', 'KWANKO_FEEDS']) {
    try {
      for (const f of JSON.parse(env[key] || '[]')) {
        const n = normalizeMerchantName(f.name || f.advertiserName || '');
        if (n) names.add(n);
      }
    } catch { /* secret absent ou mal formé : ignoré */ }
  }
  return names;
}

// ---------------------- Mémoire Neon ----------------------
async function openMemory(env) {
  if (!env.NEON_URL) return null;
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: env.NEON_URL });
  await client.connect();
  await client.query(`CREATE TABLE IF NOT EXISTS veille_annonceurs (
    network text NOT NULL, advertiser_id text NOT NULL, name text NOT NULL,
    sector text, score integer, first_seen timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (network, advertiser_id))`);
  return client;
}

async function splitNew(client, advertisers) {
  if (!client) return { fresh: advertisers, firstRun: false };
  const { rows } = await client.query('SELECT network, advertiser_id FROM veille_annonceurs');
  const seen = new Set(rows.map(r => `${r.network}:${r.advertiser_id}`));
  return { fresh: advertisers.filter(a => !seen.has(`${a.network}:${a.id}`)), firstRun: rows.length === 0 };
}

async function remember(client, advertisers) {
  if (!client || !advertisers.length) return;
  for (let i = 0; i < advertisers.length; i += 500) {
    const chunk = advertisers.slice(i, i + 500);
    const values = [], params = [];
    chunk.forEach((a, j) => {
      values.push(`($${j * 5 + 1},$${j * 5 + 2},$${j * 5 + 3},$${j * 5 + 4},$${j * 5 + 5})`);
      params.push(a.network, a.id, a.name, a.sector || null, a.score ?? null);
    });
    await client.query(`INSERT INTO veille_annonceurs (network, advertiser_id, name, sector, score)
      VALUES ${values.join(',')} ON CONFLICT (network, advertiser_id) DO NOTHING`, params);
  }
}

// ---------------------- Issue GitHub ----------------------
// Une issue par jour s'il y a des candidats : GitHub prévient par e-mail.
async function openIssue(env, title, body) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPOSITORY) return;
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/issues`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' },
    body: JSON.stringify({ title, body: body.slice(0, 60000) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) console.error(`::warning::Issue non créée : HTTP ${res.status}`);
  else console.log('Issue créée : ' + (await res.json()).html_url);
}

export async function runVeille(env = process.env) {
  const minScore = Number(env.VEILLE_MIN_SCORE || 50);
  const maxResults = Number(env.VEILLE_MAX_RESULTS || 15);
  const stats = { awin: null, cj: null, new: 0, errors: [] };
  const advertisers = [];

  for (const [network, load] of [['awin', fetchAwin], ['cj', fetchCj]]) {
    try { const list = await load(env); stats[network] = list.length; advertisers.push(...list); }
    catch (e) { stats.errors.push(e.message); console.error('::warning::' + e.message); }
  }

  const known = knownMerchantNames(env);
  for (const a of advertisers) Object.assign(a, scoreAdvertiser(a, known));

  const client = await openMemory(env).catch(e => { stats.errors.push('Mémoire Neon indisponible : ' + e.message); return null; });
  try {
    const { fresh, firstRun } = await splitNew(client, advertisers);
    stats.new = firstRun ? 0 : fresh.length;
    // Les flux ne sont examinés que pour les annonceurs proches du seuil
    // (la vérification EAN peut ajouter jusqu'à 25 points).
    const shortlist = fresh.filter(a => a.score >= minScore - 25)
      .sort((x, y) => y.score - x.score).slice(0, MAX_FEED_CHECKS);
    await enrichAwin(shortlist, env);
    await enrichCj(shortlist, env);
    for (const a of shortlist) Object.assign(a, scoreAdvertiser(a, known));
    const candidates = shortlist.filter(a => a.score >= minScore)
      .sort((x, y) => y.score - x.score || x.name.localeCompare(y.name)).slice(0, maxResults);

    const date = new Date().toISOString().slice(0, 10);
    const report = renderReport({ date, candidates, stats, firstRun });
    await mkdir('veille-report', { recursive: true });
    await writeFile('veille-report/rapport.md', report);
    await writeFile('veille-report/candidats.json', JSON.stringify(candidates, null, 2));
    if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, report);
    console.log(report);

    if (candidates.length) await openIssue(env, `Veille annonceurs ${date} : ${candidates.length} candidat(s)`, report);
    await remember(client, fresh); // mémorisé seulement après un rapport réussi
    if (stats.awin === null && stats.cj === null) process.exitCode = 1;
    return { candidates, stats };
  } finally {
    await client?.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  runVeille().catch(e => { console.error('Erreur fatale : ' + e.message); process.exit(1); });
}
