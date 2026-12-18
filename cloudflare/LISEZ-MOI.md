# HiFind sur Cloudflare — mise en ligne

Ce dossier remplace l'hébergement Vercel (les fichiers `api/*.js` et `index.html` restent inchangés).

## Ce qui a été testé
Compilation du Worker, service des pages statiques, routage identique à `vercel.json`, chargement de toutes les fonctions `api/*`, protection anti-SSRF des images.
**Non testé** (pas de réseau ni de base dans l'environnement de préparation) : la connexion réelle à Neon et les réponses avec de vraies données → à vérifier juste après le déploiement (étape 5).

## Étapes
1. Mettre le contenu de la branche `cloudflare-port` sur GitHub (dossier `cloudflare/`, `package.json`, `package-lock.json`, `.gitignore`, `index.html`, `assets/`).
2. Cloudflare → Workers & Pages → Create → Import a repository → `HIFIND.FR-1`.
   - Build command : `npm run cf:build`
   - Deploy command : `npx wrangler deploy --config cloudflare/wrangler.jsonc`
3. Settings → Variables and secrets : ajouter en *Secret* `NEON_URL` (même valeur que sur Vercel) et `TRAVELPAYOUTS_TOKEN`.
4. Tester l'adresse `hifind.<compte>.workers.dev` : accueil, une recherche, une fiche produit.
5. Domaine : ajouter `hifind.fr` à Cloudflare (Add a domain), recopier les 2 serveurs de noms chez OVH (Domaines → hifind.fr → Serveurs DNS), puis Worker → Settings → Domains & Routes → Add → Custom domain `hifind.fr` (+ `www`).
6. Après propagation (de quelques minutes à quelques heures) : vérifier https://hifind.fr, puis lancer la pub.

## Notes
- Cloudflare gratuit : 100 000 requêtes de Worker par jour et 10 ms de calcul par requête. Le cache (30 min pour les pages et l'API, 7 jours pour les images) sert à rester sous cette limite. Surveiller Worker → Observability : si des erreurs 1102 (« CPU time exceeded ») apparaissent régulièrement, l'alternative est d'attendre la réactivation de Vercel (30 décembre).
- Les réponses sont mises en cache au bord du réseau (5 min pour l'API, 24 h pour les images) : c'est ce qui évite de reconsommer des quotas à chaque visite.
- Les GitHub Actions de synchronisation (Neon) ne changent pas.
- Retour arrière : remettre les serveurs de noms d'OVH (le projet Vercel se réactive le 30 décembre).
