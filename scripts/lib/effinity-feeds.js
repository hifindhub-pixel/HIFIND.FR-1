// scripts/lib/effinity-feeds.js
//
// Liste officielle des flux Effinity de l'éditeur (API v2, productfeeds.json,
// filtre « mines ») : champs id_lien, nomprogramme, code (URL du flux),
// date_fin… Sert à réparer les URL expirées de EFFINITY_FEEDS, à ajouter
// les programmes acceptés non configurés, et à repérer les programmes
// qui ne proposent plus de flux.

const key = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const effinityProgramId = name => 'effinity_' + String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '_');

export async function loadEffinityFeedList(apiKey, fetchImpl = fetch) {
  if (!apiKey) throw new Error('EFFINITY_API_KEY manquant');
  const url = 'https://apiv2.effiliation.com/apiv2/productfeeds.json?key=' + encodeURIComponent(apiKey) + '&filter=mines';
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(30000) });
    if (res.status === 429 && attempt === 0) { await res.body?.cancel(); await new Promise(r => setTimeout(r, 5000)); continue; }
    if (!res.ok) { await res.body?.cancel(); throw new Error('liste Effinity : HTTP ' + res.status); }
    const data = await res.json();
    const rows = Array.isArray(data) ? data : (data.feeds || data.productfeeds || data.data || []);
    if (!Array.isArray(rows)) throw new Error('liste Effinity : format inconnu');
    return rows;
  }
  throw new Error('liste Effinity : HTTP 429');
}

const isLive = r => {
  if (!/^https:\/\//i.test(String(r.code || ''))) return false;
  if (!r.date_fin) return true;
  const end = Date.parse(r.date_fin);
  return !Number.isFinite(end) || end > Date.now();
};

export function reconcileEffinityFeeds(rows, feeds, { max = 30 } = {}) {
  const live = rows.filter(isLive);
  const liveCodes = new Set(live.map(r => String(r.code)));
  const byName = new Map();
  for (const r of live) {
    const k = key(r.nomprogramme || r.nom);
    if (k && !byName.has(k)) byName.set(k, r);
  }
  const repaired = [], gone = [];
  const configuredKeys = new Set();
  const out = feeds.map(f => {
    const k = key(f.name);
    configuredKeys.add(k);
    if (liveCodes.has(String(f.url))) return f;
    // Nom exact, sinon nom contenu dans l'autre (« Norauto » / « Norauto FR »)
    // pour ne jamais recréer sous un autre nom un programme déjà configuré.
    let match = byName.get(k);
    if (!match && k.length >= 4) {
      const close = [...byName.entries()].filter(([n]) => n.length >= 4 && (n.includes(k) || k.includes(n)));
      if (close.length === 1) match = close[0][1];
    }
    if (match) { repaired.push(f.name); configuredKeys.add(key(match.nomprogramme || match.nom)); return { ...f, url: String(match.code), repaired: true }; }
    gone.push(f.name);
    return f;
  });
  const usedCodes = new Set(out.map(f => String(f.url)));
  const added = [];
  for (const r of live) {
    const name = String(r.nomprogramme || r.nom || '').trim();
    const k = key(name);
    if (!k || configuredKeys.has(k) || usedCodes.has(String(r.code))) continue;
    configuredKeys.add(k);
    added.push({ name, url: String(r.code), auto: true });
    if (added.length >= max) break;
  }
  return { feeds: out.concat(added), repaired, gone, added: added.map(f => f.name) };
}
