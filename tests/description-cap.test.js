import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capDescription, DESCRIPTION_MAX } from '../scripts/lib/description-cap.js';

test('description : courte inchangée, vide -> null, espaces normalisés', () => {
  assert.equal(capDescription('Chaussure  de\n running'), 'Chaussure de running');
  assert.equal(capDescription(''), null);
  assert.equal(capDescription('   '), null);
  assert.equal(capDescription(null), null);
});

test('description : longue coupée sur un mot, sous la limite, avec « … »', () => {
  const long = ('Mot ' + 'tres-long '.repeat(200)).trim();
  const out = capDescription(long);
  assert.ok(out.length <= DESCRIPTION_MAX);
  assert.ok(out.endsWith('…'));
  assert.ok(!/\s…$/.test(out));
  assert.ok(long.startsWith(out.slice(0, -1)));
  const noSpace = 'x'.repeat(2000);
  assert.equal(capDescription(noSpace).length, DESCRIPTION_MAX);
});

test('description : les 260 premiers caractères affichés par le site sont conservés', () => {
  const long = 'A'.repeat(300) + ' ' + 'b '.repeat(500);
  assert.equal(capDescription(long).slice(0, 260), long.slice(0, 260));
});
