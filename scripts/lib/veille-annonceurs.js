// scripts/lib/veille-annonceurs.js
//
// Fonctions pures de la veille annonceurs (aucun réseau, aucune base) :
// lecture des réponses Awin / CJ, note de pertinence pour HiFind,
// texte de candidature et rapport Markdown. Testées dans
// tests/veille-annonceurs.test.js.

// Catégories HiFind et mots repérés dans le secteur, le nom ou l'URL.
export const HIFIND_CATEGORIES = [
  { id: 'high-tech',       label: 'High-Tech',          k: ['electron', 'computer', 'informatique', 'tech', 'phone', 'smartphone', 'audio', 'tv', 'camera', 'photo', 'gadget', 'ldlc', 'boulanger', 'fnac', 'darty'] },
  { id: 'gaming',          label: 'Gaming',             k: ['gaming', 'game', 'jeux video', 'jeu video', 'console', 'playstation', 'xbox', 'nintendo'] },
  { id: 'mode-sport',      label: 'Mode & Sport',       k: ['fashion', 'apparel', 'clothing', 'mode', 'vetement', 'shoe', 'chaussure', 'sneaker', 'sport', 'outdoor', 'running', 'fitness', 'bike', 'velo'] },
  { id: 'maison-jardin',   label: 'Maison & Jardin',    k: ['home', 'garden', 'maison', 'jardin', 'furniture', 'meuble', 'deco', 'bricolage', 'diy', 'appliance', 'electromenager', 'literie', 'bedding'] },
  { id: 'animalerie',      label: 'Animalerie',         k: ['pet', 'animal', 'animalerie', 'chien', 'chat', 'dog', 'cat '] },
  { id: 'beaute-sante',    label: 'Beauté & Santé',     k: ['beauty', 'beaute', 'cosmetic', 'cosmet', 'parfum', 'perfume', 'fragrance', 'health', 'sante', 'pharma', 'wellness', 'nutrition', 'skincare'] },
  { id: 'jouets-enfants',  label: 'Jouets & Enfants',   k: ['toy', 'jouet', 'baby', 'bebe', 'kids', 'enfant', 'puericulture'] },
  { id: 'cuisine-epicerie',label: 'Cuisine & Épicerie', k: ['food', 'grocery', 'epicerie', 'cuisine', 'kitchen', 'drink', 'wine', 'vin', 'cafe', 'coffee', 'bio'] },
  { id: 'auto-moto',       label: 'Auto & Moto',        k: ['auto', 'moto', 'car ', 'cars', 'tyre', 'tire', 'pneu', 'vehicle', 'motor', 'piece'] },
  { id: 'accessoires',     label: 'Accessoires',        k: ['accessor', 'jewel', 'bijou', 'watch', 'montre', 'bag', 'sac', 'luggage', 'bagage', 'lunette', 'eyewear'] },
];

// Secteurs sans produits comparables par EAN : jamais proposés.
const EXCLUDED = ['finance', 'bank', 'banque', 'insurance', 'assurance', 'credit', 'loan', 'travel', 'voyage', 'hotel',
  'flight', 'vol ', 'gambling', 'casino', 'betting', 'pari', 'dating', 'rencontre', 'education', 'formation', 'course',
  'telecom', 'mobile plan', 'forfait', 'energy', 'energie', 'utilities', 'b2b', 'software', 'saas', 'vpn', 'hosting',
  'hebergement', 'subscription', 'abonnement', 'charity', 'lottery', 'loterie', 'crypto', 'trading', 'adult'];

const strip = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function normalizeMerchantName(name) {
  return strip(name)
    .replace(/\b(fr|france|be|es|de|uk|eu)\b/g, ' ')
    .replace(/\.(fr|com|net|eu|be)\b/g, ' ')
    .replace(/\b(sas|sarl|sa|ltd|gmbh|inc)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

export function matchCategories(text) {
  const t = ' ' + strip(text) + ' ';
  return HIFIND_CATEGORIES.filter(c => c.k.some(k => t.includes(k))).map(c => c.label);
}

export function isExcluded(text) {
  const t = ' ' + strip(text) + ' ';
  return EXCLUDED.some(k => t.includes(k));
}

// ---------------------------- Awin ----------------------------
// GET /publishers/{id}/programmes?relationship=notjoined&countryCode=FR (JSON)
export function parseAwinProgrammes(data, publisherId) {
  if (!Array.isArray(data)) throw new Error('Réponse Awin inattendue');
  return data.filter(p => p && p.id && p.name).map(p => ({
    network: 'awin',
    id: String(p.id),
    name: String(p.name).trim(),
    sector: p.primarySector || '',
    country: p.primaryRegion?.countryCode || '',
    url: p.displayUrl || p.clickThroughUrl || '',
    status: String(p.status || '').toLowerCase(),
    epc: null,
    language: '',
    joinUrl: `https://ui.awin.com/awin/affiliate/${publisherId}/merchant-profile/${p.id}`,
  }));
}

// -------------------------- CJ --------------------------
// GET advertiser-lookup.api.cj.com/v2/advertiser-lookup?advertiser-ids=notjoined (XML)
const xmlDecode = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").trim();

export function xmlTag(xml, tag) {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml);
  return m ? xmlDecode(m[1]) : '';
}

export function parseCjAdvertisers(xml) {
  const head = /<advertisers\b([^>]*)>/.exec(xml);
  if (!head) {
    const err = xmlTag(xml, 'error-message') || 'réponse CJ sans <advertisers>';
    throw new Error('CJ : ' + err.slice(0, 200));
  }
  const attr = name => Number((new RegExp(`${name}="(\\d+)"`).exec(head[1]) || [])[1] || 0);
  const advertisers = xml.split(/<advertiser>/).slice(1).map(block => {
    const parent = xmlTag(block, 'parent');
    const child = xmlTag(block, 'child');
    const epc = Number.parseFloat(xmlTag(block, 'three-month-epc') || xmlTag(block, 'seven-day-epc'));
    return {
      network: 'cj',
      id: xmlTag(block, 'advertiser-id'),
      name: xmlTag(block, 'advertiser-name'),
      sector: [parent, child].filter(Boolean).join(' / '),
      country: '',
      url: xmlTag(block, 'program-url'),
      status: xmlTag(block, 'account-status').toLowerCase(),
      epc: Number.isFinite(epc) ? epc : null,
      language: xmlTag(block, 'language').toLowerCase(),
      joinUrl: 'https://members.cj.com/',
    };
  }).filter(a => a.id && a.name);
  return { total: attr('total-matched'), returned: attr('records-returned'), page: attr('page-number'), advertisers };
}

export function isFrenchCj(a) {
  return a.language.startsWith('fr') || /\.fr(\/|$)/i.test(a.url);
}

// ---------------------- EAN ----------------------
// Même contrôle que scripts/lib/cj-refresh.js : longueur GTIN + clé.
export function validGtin(value) {
  for (const part of String(value ?? '').split(/[\s,;|]+/)) {
    const code = part.trim().replace(/\.0$/, '');
    if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(code) || /^0+$/.test(code)) continue;
    const digits = code.split('').map(Number), check = digits.pop();
    const sum = digits.reverse().reduce((t, d, i) => t + d * (i % 2 === 0 ? 3 : 1), 0);
    if ((10 - sum % 10) % 10 === check) return code;
  }
  return null;
}

export function eanSummary(values) {
  const sampled = values.length;
  const valid = values.filter(v => validGtin(v)).length;
  return { sampled, valid, ratio: sampled ? valid / sampled : 0 };
}

// Colonnes EAN possibles d'une ligne de flux Awin (en-têtes en minuscules).
export function eanFromFeedRow(row) {
  for (const k of ['ean', 'product_gtin', 'gtin', 'upc', 'isbn']) if (row?.[k]) return row[k];
  return '';
}

// Ligne de la liste de flux Awin -> identité annonceur.
export function awinFeedAdvertiser(row) {
  return {
    advertiserId: String(row['Advertiser ID'] || row.advertiserId || row['Advertiser Id'] || ''),
    name: row['Advertiser Name'] || row.advertiserName || '',
    language: String(row.Language || row.language || '').toLowerCase(),
    count: Number.parseInt(row['No of products'] || row.productCount || '0', 10) || 0,
    url: row.URL || row.url || row.downloadUrl || '',
  };
}

// ---------------------- Note de pertinence ----------------------
// Note sur 100. Règles volontairement simples et lisibles : la décision
// finale (postuler ou non) reste humaine.
export function scoreAdvertiser(a, knownNames = new Set()) {
  const reasons = [];
  const text = `${a.sector} ${a.name} ${a.url}`;
  if (a.status && !['active', ''].includes(a.status)) return { score: 0, categories: [], reasons: ['programme inactif'] };
  if (isExcluded(a.sector) || (!a.sector && isExcluded(a.name))) return { score: 0, categories: [], reasons: ['secteur sans produits comparables'] };

  let score = 0;
  const categories = matchCategories(text);
  if (categories.length) { score += 50; reasons.push('catégorie HiFind : ' + categories.slice(0, 2).join(', ')); }
  else reasons.push('catégorie non reconnue');

  if (a.network === 'awin' && a.country === 'FR') { score += 15; reasons.push('programme France'); }
  if (a.network === 'cj' && isFrenchCj(a)) { score += 15; reasons.push('programme français'); }
  if (/\.fr(\/|$)/i.test(a.url)) score += 5;

  if (a.epc !== null) {
    if (a.epc >= 0.1) { score += 20; reasons.push(`EPC ${a.epc.toFixed(2)}`); }
    else if (a.epc > 0) { score += 10; reasons.push(`EPC ${a.epc.toFixed(2)}`); }
  } else if (a.network === 'awin') score += 10; // Awin ne publie pas l'EPC des programmes non rejoints

  const f = a.feed;
  if (f?.softJoin) { score += 10; reasons.push('flux accessible sans candidature'); }
  if (f?.sampled) {
    const pct = Math.round(f.ratio * 100);
    if (f.ratio >= 0.5) { score += 15; reasons.push(`EAN valides : ${pct} % de ${f.sampled} produits testés`); }
    else if (f.ratio < 0.2) { score = Math.min(score, 20); reasons.push(`flux quasi sans EAN (${pct} %) : comparaison impossible`); }
    else reasons.push(`EAN partiels : ${pct} %`);
  }

  const key = normalizeMerchantName(a.name);
  if (key && knownNames.has(key)) { score -= 30; reasons.push('déjà présent sur HiFind via un autre réseau'); }

  return { score: Math.max(0, Math.min(100, score)), categories, reasons };
}

// ---------------------- Texte de candidature ----------------------
export function applicationText(a, categories = []) {
  const cat = categories.length ? categories.slice(0, 2).join(' et ').toLowerCase() : 'vos catégories de produits';
  return [
    'Bonjour,',
    '',
    `HiFind (https://hifind.fr) est un comparateur de prix français qui rapproche les offres de plusieurs marchands par code EAN, afin de montrer à l'internaute le meilleur prix pour un même produit. Nous souhaitons intégrer ${a.name} sur nos pages ${cat}.`,
    '',
    "Nous utilisons uniquement votre flux produits officiel et vos liens trackés, sans achat de mots-clés sur votre marque ni code promo non autorisé. Chaque fiche affiche le prix, la disponibilité et un lien direct vers votre site.",
    '',
    'Merci pour votre étude de notre candidature.',
    'L’équipe HiFind',
  ].join('\n');
}

// ---------------------- Rapport ----------------------
export function feedLabel(f) {
  if (!f) return 'non vérifié';
  if (f.sampled) return `${f.products ? f.products + ' produits, ' : ''}${Math.round(f.ratio * 100)} % EAN`;
  return f.note || 'non vérifié';
}

export function renderReport({ date, candidates, stats, firstRun = false }) {
  const lines = [`# Veille annonceurs HiFind — ${date}`, ''];
  lines.push(`Annonceurs non rejoints examinés : Awin ${stats.awin ?? 'indisponible'}, CJ ${stats.cj ?? 'indisponible'}. Nouveaux depuis la dernière veille : ${stats.new}.`);
  if (firstRun) lines.push('', '_Premier passage : tous les annonceurs existants sont mémorisés, seuls les mieux notés sont listés. Les prochains rapports ne montreront que les nouveaux._');
  if (stats.errors?.length) lines.push('', ...stats.errors.map(e => `> ⚠️ ${e}`));
  lines.push('');
  if (!candidates.length) { lines.push('Aucun nouvel annonceur pertinent aujourd’hui.'); return lines.join('\n') + '\n'; }
  lines.push('| Note | Réseau | Annonceur | Secteur | Flux / EAN | Pourquoi |', '|---:|---|---|---|---|---|');
  for (const c of candidates) {
    lines.push(`| ${c.score} | ${c.network.toUpperCase()} | [${c.name.replace(/\|/g, '/')}](${c.joinUrl}) (ID ${c.id}) | ${(c.sector || '—').replace(/\|/g, '/')} | ${feedLabel(c.feed)} | ${c.reasons.join(' ; ').replace(/\|/g, '/')} |`);
  }
  const soft = candidates.filter(c => c.feed?.softJoin);
  if (soft.length) {
    lines.push('', '## Flux utilisables sans candidature', '');
    lines.push('Ces annonceurs acceptent les éditeurs automatiquement (« soft membership » Awin) : leur flux est déjà accessible avec ta clé. Il suffit de les ajouter au secret `AWIN_FEEDS`.', '');
    for (const c of soft) lines.push(`- **${c.name}** (ID ${c.id}) : ${c.feed.products} produits`);
  }
  const toApply = candidates.filter(c => !c.feed?.softJoin);
  if (!toApply.length) return lines.join('\n') + '\n';
  lines.push('', '## Candidatures prêtes à envoyer', '');
  lines.push('Si la colonne Flux / EAN indique « non vérifié », contrôler sur la fiche que l’annonceur propose un **flux produits avec EAN** avant de postuler.', '');
  for (const c of toApply) {
    const where = c.network === 'cj' ? `CJ → Advertisers → rechercher l’ID ${c.id} → Apply to program` : `[fiche Awin](${c.joinUrl}) → Rejoindre le programme`;
    lines.push(`<details><summary><b>${c.name}</b> (${c.network.toUpperCase()}, note ${c.score})</summary>`, '', `Où postuler : ${where}`, '', '```text', applicationText(c, c.categories), '```', '</details>', '');
  }
  return lines.join('\n') + '\n';
}

// ---------------- Annonceurs acceptés à brancher ----------------
// Compare les programmes rejoints (Awin : liste de flux ; CJ : productFeeds)
// aux flux configurés dans les secrets, et repère les annonceurs CJ
// importés sans lien tracké (aucune commission).
const isFr = l => ['fr', 'french', 'français', 'francais'].includes(String(l || '').toLowerCase()) || String(l || '').toLowerCase().startsWith('fr');

export function pendingIntegrations({ awinRows = [], awinFeeds = [], cjJoined = [], cjFeeds = [], cjLinks = {}, cjKey = n => n }) {
  const awinConfigured = new Set(awinFeeds.map(f => normalizeMerchantName(f.name)));
  const awin = new Map();
  for (const row of awinRows) {
    const r = awinFeedAdvertiser(row);
    const membership = String(row['Membership Status'] || row.membershipStatus || '').toLowerCase();
    if (!['joined', 'active'].includes(membership) || !isFr(r.language) || !(r.count > 0)) continue;
    const key = normalizeMerchantName(r.name);
    if (!key || awinConfigured.has(key)) continue;
    if (!awin.has(key) || awin.get(key).count < r.count) awin.set(key, { network: 'awin', id: r.advertiserId, name: r.name, count: r.count });
  }

  const cjIds = new Set(cjFeeds.flatMap(f => [f.advertiserId, f.adId]).filter(Boolean).map(String));
  const cjNames = new Set(cjFeeds.map(f => normalizeMerchantName(f.name)));
  const cj = new Map();
  for (const f of cjJoined) {
    const id = String(f.advertiserId || '');
    if (!id || !isFr(f.language) || !(Number(f.productCount) > 0)) continue;
    if (cjIds.has(id) || cjNames.has(normalizeMerchantName(f.advertiserName))) continue;
    const count = Number(f.productCount);
    if (!cj.has(id) || cj.get(id).count < count) cj.set(id, { network: 'cj', id, name: f.advertiserName, count });
  }

  const untracked = cjFeeds.filter(f => f.name && !cjLinks[cjKey(f.name)])
    .map(f => ({ name: f.name, id: String(f.advertiserId || f.adId || ''), key: cjKey(f.name) }));

  const byCount = (a, b) => b.count - a.count;
  return { awin: [...awin.values()].sort(byCount), cj: [...cj.values()].sort(byCount), untracked };
}

export function renderIntegrations(p) {
  const lines = [];
  if (p.cj.length || p.awin.length) {
    lines.push('', '## Annonceurs acceptés à brancher', '',
      'Ces annonceurs t’ont accepté mais leur flux n’est pas encore importé par HiFind.', '');
    if (p.cj.length) {
      lines.push('**CJ** : ajouter ces entrées au secret `CJ_FEEDS` (Settings → Secrets → Actions), puis ajouter leur lien tracké dans `scripts/lib/cj-links.js`.', '', '```json');
      lines.push(p.cj.map(a => JSON.stringify({ name: a.name, advertiserId: a.id })).join(',\n'));
      lines.push('```', '');
      for (const a of p.cj) lines.push(`- ${a.name} (ID ${a.id}) : ${a.count.toLocaleString('fr-FR')} produits`);
    }
    if (p.awin.length) {
      lines.push('', '**Awin** : lancer la tâche **Discover Feeds**, puis ajouter ces flux au secret `AWIN_FEEDS` (l’adresse du flux contient ta clé : elle n’est jamais affichée ici).', '');
      for (const a of p.awin) lines.push(`- ${a.name} (ID ${a.id}) : ${a.count.toLocaleString('fr-FR')} produits`);
    }
  }
  if (p.untracked.length) {
    lines.push('', '## Annonceurs CJ importés sans lien tracké', '',
      `Ces ${p.untracked.length} annonceurs sont sur le site mais leurs liens ne rapportent **aucune commission**. Pour chacun : fiche annonceur CJ → Links → lien texte générique, puis ajouter \`domaine\` et \`linkId\` dans \`scripts/lib/cj-links.js\` sous la clé indiquée.`, '',
      '| Annonceur | ID | Clé |', '|---|---|---|');
    for (const u of p.untracked) lines.push(`| ${u.name.replace(/\|/g, '/')} | ${u.id || '—'} | \`${u.key}\` |`);
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}
