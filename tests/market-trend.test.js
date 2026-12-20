import { test } from 'node:test';
import assert from 'node:assert/strict';
import { marketTrendScore, buzzTermsFromRss, diversify, familyKey, COMPUTE_TREND_SQL } from '../scripts/lib/market-trend.js';

test('un produit vendu partout et qui se diffuse passe devant un produit confidentiel', () => {
  assert.ok(marketTrendScore({ merchants: 8, gained: 2 }) > marketTrendScore({ merchants: 2 }));
});
test('baisse de prix, nouveauté et buzz font monter, avec des plafonds', () => {
  const base = marketTrendScore({ merchants: 4 });
  assert.ok(marketTrendScore({ merchants: 4, dropPct: 20 }) > base);
  assert.ok(marketTrendScore({ merchants: 4, isNew: true }) > base);
  assert.ok(marketTrendScore({ merchants: 4, buzz: true }) > base);
  assert.ok(marketTrendScore({ merchants: 1e6, gained: 1e6, dropPct: 1e6, isNew: true, buzz: true }) <= 90);
});
test('les tendances Google gardent les termes produits et écartent le bruit', () => {
  const xml = '<rss><channel><title>Daily</title><item><title>iphone 17 pro</title></item><item><title>PSG match</title></item><item><title>abc</title></item></channel></rss>';
  assert.deepEqual(buzzTermsFromRss(xml), ['iphone 17 pro']);
});
test('une même famille ne monopolise pas le haut de page', () => {
  const rows = [1,2,3,4].map(i => ({ brand: 'Xiaomi', title: `Xiaomi REDMI Note 15 ${i} 256 GO` })).concat([{ brand: 'Apple', title: 'Apple iPhone 17' }]);
  const out = diversify(rows);
  assert.equal(familyKey(out[2]), familyKey({ brand: 'Apple', title: 'Apple iPhone 17' }));
  assert.equal(out.length, rows.length);
});
test('le calcul SQL lit la couverture, l’historique et le buzz', () => {
  assert.match(COMPUTE_TREND_SQL, /merchant_aliases/);
  assert.match(COMPUTE_TREND_SQL, /14 days/);
  assert.match(COMPUTE_TREND_SQL, /unnest\(\$1::text\[\]\)/);
});
