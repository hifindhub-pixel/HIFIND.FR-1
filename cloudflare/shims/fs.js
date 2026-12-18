// Remplace `node:fs` : api/produit.js lit index.html au chargement ;
// sur Workers, le fichier est embarqué à la compilation (règle « Text »).
import indexHtml from '../../index.html';

export function readFileSync() { return indexHtml; }
export default { readFileSync };
