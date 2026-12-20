// scripts/lib/description-cap.js
//
// Les descriptions de flux font souvent plusieurs Ko alors que le site n'en
// affiche que 260 caractères (fiche produit) et 500 au plus (données
// structurées). Les stocker en entier remplissait la base Neon (1 Go).
export const DESCRIPTION_MAX = 500;

export function capDescription(text, max = DESCRIPTION_MAX) {
  if (text == null) return null;
  const clean = String(text).replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.\-–]+$/, '') + '…';
}
