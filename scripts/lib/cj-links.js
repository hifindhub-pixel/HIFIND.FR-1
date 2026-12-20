// scripts/lib/cj-links.js
//
// Liens de clic CJ génériques par annonceur. CJ ne fournit pas de lien
// tracké dans son API produits : chaque URL produit est enveloppée dans
// le lien générique de l'annonceur (fiche annonceur > Links > lien texte),
// réutilisable via ?url=. Sans entrée ici, l'URL brute est utilisée et
// AUCUNE commission n'est enregistrée.
//
// Clé = nom du flux CJ_FEEDS en minuscules, caractères non alphanumériques
// remplacés par « _ » (voir cjFeedKey).
export const CJ_LINKS = {
  notino: { domain: 'jdoqocy.com', linkId: '12907546' },
  // A completer au fur et a mesure : sandisk, ugreen, wd, stiga_sports,
  // babybjorn, printworks, irobot, first_class_watches, skechers,
  // ecosupplements, onebioshop. Sans entree ici, l'URL brute (non
  // trackee) est utilisee en repli plutot que de faire planter le sync.
};

export function cjFeedKey(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '_');
}
