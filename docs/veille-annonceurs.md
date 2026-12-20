# Veille annonceurs (Awin + CJ)

Tous les jours à 8h (heure de Paris), la tâche **Veille annonceurs** liste les annonceurs Awin et CJ auxquels HiFind n'est pas encore inscrit. Elle note leur pertinence et signale uniquement les **nouveaux**.

## Ce que tu reçois

- Une **issue GitHub** « Veille annonceurs AAAA-MM-JJ : N candidat(s) », envoyée par e-mail par GitHub (seulement s'il y a des candidats).
- Pour chaque annonceur : note sur 100, raison, lien vers sa fiche et texte de candidature prêt à coller.
- Le même rapport dans le résumé du job (onglet Actions) et en pièce jointe du job (30 jours).

## Note de pertinence (sur 100)

| Critère | Points |
|---|---|
| Secteur correspondant à une catégorie HiFind | +50 |
| Programme France / en français | +15 |
| Site en .fr | +5 |
| EPC CJ ≥ 0,10 € (ou > 0) | +20 (ou +10) |
| Awin (EPC non publié avant inscription) | +10 |
| Flux Awin lisible sans candidature (auto-acceptation) | +10 |
| EAN valides dans ≥ 50 % des produits testés | +15 |
| EAN valides dans < 20 % des produits testés | note plafonnée à 20 |
| Déjà sur HiFind via un autre réseau | −30 |
| Finance, voyage, jeux d'argent, abonnements, logiciels… | note 0 |

Seuil d'affichage : 50 (variable `VEILLE_MIN_SCORE`), 15 annonceurs au maximum par jour (`VEILLE_MAX_RESULTS`).

## Vérification des EAN

Pour les 30 annonceurs les mieux placés de chaque passage, le script lit jusqu'à 300 produits et compte les EAN valides (clé de contrôle vérifiée) :

- **Awin** : la liste de flux (clé `AWIN_FEED_LIST_KEY`) contient aussi les annonceurs à acceptation automatique. Leur flux est lu directement. Ils apparaissent dans « Flux utilisables sans candidature » : il suffit de les ajouter à `AWIN_FEEDS`. Pour les autres, le flux n'est visible qu'après inscription (colonne « flux visible après inscription »).
- **CJ** : le catalogue est interrogé par annonceur (même requête que `refresh-cj-offers.js`). Si CJ ne montre pas les produits avant inscription, le rapport l'indique (« catalogue non consultable avant inscription »).

## Annonceurs acceptés à brancher

Chaque passage compare les programmes rejoints aux flux configurés :

- **CJ** : programmes rejoints avec un flux français absent de `CJ_FEEDS`. Le rapport donne les entrées JSON prêtes à ajouter au secret.
- **Awin** : programmes rejoints (liste des flux, clé `AWIN_FEED_LIST_KEY`) absents de `AWIN_FEEDS`. L'adresse du flux contient la clé : elle n'est jamais affichée (dépôt public). Lancer **Discover Feeds** pour la récupérer.
- **CJ sans lien tracké** : flux de `CJ_FEEDS` sans entrée dans `scripts/lib/cj-links.js`. Leurs clics ne rapportent aucune commission.

Une issue n'est ouverte que s'il y a du neuf (nouveau candidat ou nouvel annonceur accepté). Les listes persistantes restent visibles dans le résumé de chaque passage.

## Ce qui reste humain

Le script **ne postule jamais tout seul** : la candidature se fait dans l'interface Awin ou CJ (conditions d'utilisation des réseaux). CJ ne fournit pas de lien direct vers la fiche d'un annonceur : rechercher son ID dans Advertisers. Quand la colonne Flux / EAN indique « non vérifié » ou « après inscription », contrôler la présence d'un flux avec EAN sur la fiche avant de postuler.

## Secrets utilisés (déjà présents pour la synchro)

`AWIN_API_KEY` (jeton de l'API éditeur Awin, comme `list-merchants.js` ; `AWIN_OAUTH_TOKEN` en secours), `AWIN_FEED_LIST_KEY` (liste des flux), `CJ_TOKEN`, `CJ_PUBLISHER_ID`, et les `*_FEEDS` pour repérer les doublons.

## Mémoire

Fichier `veille-memory/seen.json` gardé dans le **cache GitHub Actions** (onglet Actions → Caches, entrées `veille-memory-…`). Rien n'est écrit dans Neon. Le premier passage mémorise tout l'existant et ne montre que les mieux notés. Pour repartir de zéro : supprimer les caches `veille-memory-…`.

Le cache GitHub expire après 7 jours sans passage : si la veille est arrêtée plus d'une semaine, le passage suivant se comporte comme un premier passage.

## Lancer à la main

Actions → **Veille annonceurs** → Run workflow.
