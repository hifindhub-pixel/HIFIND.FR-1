// scripts/lib/awin-auto-feeds.js
//
// Branchement automatique des flux Awin des annonceurs qui ont accepté
// HiFind, sans passer par le secret AWIN_FEEDS. La liste des flux
// (productdata.awin.com, clé AWIN_FEED_LIST_KEY) donne pour chaque flux
// visible l'annonceur, la langue, le statut d'adhésion et l'URL.
//
// Règles :
// - flux français d'un programme rejoint, avec des produits ;
// - jamais un annonceur déjà présent dans AWIN_FEEDS, reconnu par son
//   identifiant d'annonceur (via l'identifiant de flux /fid/ des URL
//   configurées) puis par program_id : un nom différent (« Foot Store 2 »
//   contre « Foot Store FR ») ne doit pas créer un 2e marchand ;
// - pas de verticale sans produits comparables (voyage, services…) ;
// - un seul flux par annonceur (le plus gros), plafond par nuit.

// Normalisation des vendeurs splittés : partagée avec syncAwin.
export function awinDisplayName(name) {
  const n = String(name || '');
  if (/^Rue du Commerce [A-Z]/.test(n)) return 'Rue du Commerce';
  if (/^Rakuten FR\d/.test(n)) return 'Rakuten';
  if (/^AliExpress [A-Z]/.test(n)) return 'AliExpress';
  if (/^ManoMano [A-Z]/.test(n)) return 'ManoMano';
  if (/^Whirlpool [A-Z]/.test(n)) return 'Whirlpool';
  if (/^Velostore [A-Z]/.test(n)) return 'Velostore';
  if (n === 'Foot Store 2') return 'Footstore';
  return n;
}

export function awinProgramId(displayName) {
  return 'awin_' + String(displayName).toLowerCase().replace(/[^a-z0-9]/g, '_');
}

// Nom affiché d'un annonceur ajouté automatiquement : « Autodoc FR » -> « Autodoc ».
export function autoDisplayName(advertiserName) {
  return String(advertiserName || '').replace(/\s*[-–(]?\s*\b(FR|France)\b\)?\s*$/i, '').trim() || String(advertiserName || '').trim();
}

// Colonnes nécessaires à syncAwin (EAN compris), quelle que soit l'URL
// d'exemple fournie par la liste.
export const AWIN_COLUMNS = [
  'aw_deep_link', 'product_name', 'aw_product_id', 'merchant_product_id',
  'merchant_image_url', 'aw_image_url', 'search_price', 'store_price', 'currency',
  'brand_name', 'ean', 'product_GTIN', 'upc', 'isbn',
  'delivery_cost', 'delivery_time', 'in_stock',
];

export function withAwinColumns(url) {
  const u = String(url || '');
  if (!/productdata\.awin\.com\/datafeed\/download\//.test(u)) return u;
  const cols = 'columns/' + AWIN_COLUMNS.join(',') + '/';
  if (/\/columns\/[^/]+\//.test(u)) return u.replace(/\/columns\/[^/]+\//, '/' + cols);
  if (/\/format\//.test(u)) return u.replace(/\/format\//, '/' + cols + 'format/');
  return u.replace(/\/?$/, '/') + cols;
}

const feedIdOfUrl = url => (String(url || '').match(/\/fid\/(\d+)/) || [])[1] || '';
const isFr = l => { const s = String(l || '').toLowerCase(); return s === 'fr' || s.startsWith('fr') || s === 'french'; };
const EXCLUDED_VERTICALS = /travel|voyage|finance|insurance|telecom|services|utilities|b2b|gambling|dating/i;

export function selectAutoAwinFeeds(rows, configuredFeeds = [], { isClosed = () => false, max = 30 } = {}) {
  const field = (r, ...keys) => { for (const k of keys) if (r[k] != null && r[k] !== '') return r[k]; return ''; };
  const norm = rows.map(r => ({
    feedId: String(field(r, 'Feed ID', 'feedId', 'Feed Id')),
    advertiserId: String(field(r, 'Advertiser ID', 'advertiserId', 'Advertiser Id')),
    advertiserName: String(field(r, 'Advertiser Name', 'advertiserName')),
    language: field(r, 'Language', 'language'),
    membership: String(field(r, 'Membership Status', 'membershipStatus')).toLowerCase(),
    vertical: String(field(r, 'Vertical', 'vertical', 'Primary Sector')),
    count: Number.parseInt(field(r, 'No of products', 'productCount') || '0', 10) || 0,
    url: String(field(r, 'URL', 'Example Download URL', 'url', 'downloadUrl')),
  }));

  const configuredFids = new Set(configuredFeeds.map(f => feedIdOfUrl(f.url)).filter(Boolean));
  const configuredAdvertisers = new Set(norm.filter(r => configuredFids.has(r.feedId)).map(r => r.advertiserId).filter(Boolean));
  const configuredPrograms = configuredProgramKeys(configuredFeeds);

  const best = new Map();
  for (const r of norm) {
    if (!r.advertiserId || !r.url || !(r.count > 0)) continue;
    if (!['joined', 'active'].includes(r.membership) || !isFr(r.language)) continue;
    if (EXCLUDED_VERTICALS.test(r.vertical)) continue;
    if (configuredAdvertisers.has(r.advertiserId) || configuredFids.has(r.feedId)) continue;
    const name = autoDisplayName(r.advertiserName);
    const programId = awinProgramId(name);
    if (configuredPrograms.has(programId) || isClosed(programId)) continue;
    const prev = best.get(r.advertiserId);
    if (!prev || prev.count < r.count) best.set(r.advertiserId, { ...r, name, programId });
  }
  return [...best.values()].sort((a, b) => b.count - a.count).slice(0, max)
    .map(r => ({ name: r.name, url: withAwinColumns(r.url), auto: true, advertiserId: r.advertiserId, feedId: r.feedId, count: r.count }));
}

// ------------- Réparation des flux Awin configurés expirés -------------
// Une URL de AWIN_FEEDS dont l'identifiant de flux (/fid/) n'existe plus
// dans la liste Awin est remplacée par le flux actuel du même annonceur
// (programme rejoint, français), reconnu par son nom. Les vendeurs splittés
// (plusieurs entrées pour un même nom affiché) ne sont jamais réparés
// automatiquement : choisir le bon morceau reste une décision humaine.
const nameKey = n => String(n || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function configuredProgramKeys(feeds) {
  const keys = new Set();
  for (const f of feeds) {
    const display = awinDisplayName(f.name);
    keys.add(awinProgramId(display));
    keys.add(awinProgramId(autoDisplayName(display)));
  }
  return keys;
}

export function repairAwinFeeds(rows, feeds) {
  const field = (r, ...ks) => { for (const k of ks) if (r[k] != null && r[k] !== '') return r[k]; return ''; };
  const listed = rows.map(r => ({
    feedId: String(field(r, 'Feed ID', 'feedId', 'Feed Id')),
    name: String(field(r, 'Advertiser Name', 'advertiserName')),
    language: field(r, 'Language', 'language'),
    membership: String(field(r, 'Membership Status', 'membershipStatus')).toLowerCase(),
    count: Number.parseInt(field(r, 'No of products', 'productCount') || '0', 10) || 0,
    url: String(field(r, 'URL', 'Example Download URL', 'url', 'downloadUrl')),
  }));
  const liveFids = new Set(listed.map(r => r.feedId).filter(Boolean));
  const displayCount = new Map();
  for (const f of feeds) { const d = nameKey(awinDisplayName(f.name)); displayCount.set(d, (displayCount.get(d) || 0) + 1); }

  const repaired = [], stale = [];
  const out = feeds.map(f => {
    const fid = feedIdOfUrl(f.url);
    if (!fid || liveFids.has(fid)) return f;
    const display = awinDisplayName(f.name);
    if (displayCount.get(nameKey(display)) > 1) { stale.push(f.name); return f; }
    const wanted = new Set([nameKey(display), nameKey(autoDisplayName(display))]);
    const best = listed.filter(r => r.url && r.count > 0 && ['joined', 'active'].includes(r.membership) && isFr(r.language)
      && (wanted.has(nameKey(r.name)) || wanted.has(nameKey(autoDisplayName(r.name)))))
      .sort((a, b) => b.count - a.count)[0];
    if (!best) { stale.push(f.name); return f; }
    repaired.push(f.name);
    return { ...f, url: withAwinColumns(best.url), repaired: true };
  });
  return { feeds: out, repaired, stale };
}
