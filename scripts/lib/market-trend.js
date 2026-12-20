// Score « tendance du marché » par EAN, recalculé plusieurs fois par jour.
// Aucune donnée de vente n'est disponible : on mesure ce que le marché montre.
//  - couverture : nombre de marchands qui référencent le produit (on stocke ce qui se vend) ;
//  - dynamique : marchands gagnés depuis 14 jours (le produit se diffuse) ;
//  - prix : baisse du prix le plus bas sur 30 jours (les promos font acheter) ;
//  - nouveauté : produit apparu depuis moins de 60 jours et déjà chez 3 marchands ;
//  - buzz : le produit correspond à une recherche en forte hausse sur Google en France.
// Les clics et vues du site s'ajoutent en direct dans api/products.js.

export const TREND_TABLE_SQL = `
  CREATE TABLE IF NOT EXISTS product_trend (
    ean TEXT PRIMARY KEY,
    score DOUBLE PRECISION NOT NULL,
    merchants INTEGER NOT NULL,
    merchants_gained INTEGER NOT NULL DEFAULT 0,
    price_drop_pct NUMERIC(6,2) NOT NULL DEFAULT 0,
    first_seen TIMESTAMPTZ,
    buzz_term TEXT,
    computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_product_trend_score ON product_trend(score DESC);
`;

export function marketTrendScore({ merchants = 0, gained = 0, dropPct = 0, isNew = false, buzz = false } = {}) {
  const breadth = Math.min(30, Math.log1p(Math.max(0, merchants)) * 14);
  const momentum = Math.min(15, Math.max(0, gained) * 5);
  const drop = Math.min(15, Math.max(0, dropPct) * 0.6);
  return breadth + momentum + drop + (isNew && merchants >= 3 ? 10 : 0) + (buzz ? 20 : 0);
}

// Même formule, côté base.
export const MARKET_TREND_SCORE_SQL = `(
  LEAST(30, LN(1 + GREATEST(0, c.merchants)) * 14)
  + LEAST(15, GREATEST(0, c.merchants - COALESCE(prev.merchant_count, c.merchants)) * 5)
  + LEAST(15, GREATEST(0, COALESCE(drop.pct, 0)) * 0.6)
  + CASE WHEN first.first_seen > NOW() - INTERVAL '60 days' AND c.merchants >= 3 THEN 10 ELSE 0 END
  + CASE WHEN buzz.term IS NOT NULL THEN 20 ELSE 0 END
)`;

export const COMPUTE_TREND_SQL = `
  WITH c AS (
    SELECT p.ean, MIN(p.price) AS min_price,
      COUNT(DISTINCT COALESCE(ma.merchant_id::text, p.program_id))::int AS merchants,
      MIN(lower(COALESCE(p.brand,'') || ' ' || COALESCE(p.title,''))) AS label
    FROM products p
    LEFT JOIN merchant_aliases ma ON ma.raw_program_id = p.program_id
    WHERE p.status = 'enabled' AND p.ean IS NOT NULL AND p.price > 0
      AND p.program_id NOT LIKE '%darty%'
    GROUP BY p.ean
    HAVING COUNT(DISTINCT COALESCE(ma.merchant_id::text, p.program_id)) >= 2
  ),
  prev AS (
    SELECT DISTINCT ON (ean) ean, merchant_count FROM price_history
    WHERE observed_at <= NOW() - INTERVAL '14 days'
    ORDER BY ean, observed_at DESC
  ),
  drop AS (
    SELECT h.ean, (MAX(h.min_price) - MIN(c2.min_price)) / NULLIF(MAX(h.min_price), 0) * 100 AS pct
    FROM price_history h JOIN c c2 USING (ean)
    WHERE h.observed_at > NOW() - INTERVAL '30 days'
    GROUP BY h.ean
  ),
  first AS (
    SELECT ean, MIN(observed_at) AS first_seen FROM price_history GROUP BY ean
  ),
  buzz AS (
    SELECT DISTINCT ON (c3.ean) c3.ean, t.term
    FROM c c3 JOIN unnest($1::text[]) AS t(term)
      ON c3.label LIKE '%' || t.term || '%'
    ORDER BY c3.ean, length(t.term) DESC
  )
  INSERT INTO product_trend (ean, score, merchants, merchants_gained, price_drop_pct, first_seen, buzz_term, computed_at)
  SELECT c.ean, ${MARKET_TREND_SCORE_SQL}, c.merchants,
    GREATEST(0, c.merchants - COALESCE(prev.merchant_count, c.merchants)),
    ROUND(GREATEST(0, COALESCE(drop.pct, 0))::numeric, 2), first.first_seen, buzz.term, NOW()
  FROM c
  LEFT JOIN prev USING (ean) LEFT JOIN drop USING (ean)
  LEFT JOIN first USING (ean) LEFT JOIN buzz USING (ean)
  ON CONFLICT (ean) DO UPDATE SET score = EXCLUDED.score, merchants = EXCLUDED.merchants,
    merchants_gained = EXCLUDED.merchants_gained, price_drop_pct = EXCLUDED.price_drop_pct,
    first_seen = EXCLUDED.first_seen, buzz_term = EXCLUDED.buzz_term, computed_at = EXCLUDED.computed_at
`;

// Termes de recherche en hausse : on garde ceux qui peuvent nommer un produit.
const STOP = new Set(['match', 'meteo', 'météo', 'resultat', 'résultat', 'direct', 'mort', 'deces', 'décès', 'election', 'élection']);
export function buzzTermsFromRss(xml) {
  const terms = new Set();
  const re = /<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([^<\]]+)/g;
  let m;
  while ((m = re.exec(String(xml || '')))) {
    const t = m[1].trim().toLowerCase().normalize('NFC');
    if (t.length < 5 || t.length > 60) continue;
    if (t.split(/\s+/).some(w => STOP.has(w))) continue;
    if (!/[a-z]/.test(t)) continue;
    terms.add(t.replace(/[%_\\]/g, ''));
  }
  return [...terms];
}

// Évite qu'une famille (ex. dix Redmi Note 15) occupe tout le haut de page.
export function familyKey(p) {
  const brand = String(p.brand || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  let title = String(p.title || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (brand && title.startsWith(brand)) title = title.slice(brand.length);
  const words = title.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w && !/^\d+(go|gb|to|tb)$/.test(w));
  return brand + '|' + words.slice(0, 2).join(' ');
}

export function diversify(rows, { perFamily = 2, perBrand = 4, head = 24 } = {}) {
  const fam = new Map(), brand = new Map(), first = [], rest = [];
  for (const p of rows) {
    if (first.length >= head) { rest.push(p); continue; }
    const f = familyKey(p), b = f.split('|')[0];
    if ((fam.get(f) || 0) >= perFamily || (b && (brand.get(b) || 0) >= perBrand)) { rest.push(p); continue; }
    fam.set(f, (fam.get(f) || 0) + 1); if (b) brand.set(b, (brand.get(b) || 0) + 1);
    first.push(p);
  }
  return first.concat(rest);
}
