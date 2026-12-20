import pkg from 'pg';
import { TREND_TABLE_SQL, COMPUTE_TREND_SQL, buzzTermsFromRss } from './lib/market-trend.js';
const { Client } = pkg;

const NEON_URL = process.env.NEON_URL;
if (!NEON_URL) throw new Error('NEON_URL manquant');

async function fetchBuzz() {
  try {
    const res = await fetch('https://trends.google.com/trending/rss?geo=FR', { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return buzzTermsFromRss(await res.text());
  } catch (error) {
    console.warn('Tendances Google indisponibles, score calculé sans :', error.message);
    return [];
  }
}

const client = new Client({ connectionString: NEON_URL });
try {
  const terms = await fetchBuzz();
  console.log(`${terms.length} recherches en hausse récupérées`);
  await client.connect();
  await client.query(TREND_TABLE_SQL);
  const r = await client.query(COMPUTE_TREND_SQL, [terms]);
  const del = await client.query(`DELETE FROM product_trend WHERE computed_at < NOW() - INTERVAL '2 days'`);
  const top = await client.query(`SELECT t.score::int, t.merchants, t.merchants_gained, t.price_drop_pct, t.buzz_term,
      (SELECT title FROM products p WHERE p.ean = t.ean LIMIT 1) AS title
    FROM product_trend t ORDER BY score DESC LIMIT 15`);
  console.log(`✅ ${r.rowCount} produits notés, ${del.rowCount} anciens retirés`);
  console.table(top.rows);
} finally {
  await client.end();
}
