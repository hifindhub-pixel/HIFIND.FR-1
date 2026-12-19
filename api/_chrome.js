// Habillage commun des pages serveur (catégorie, marchand, marque, tendances…):
// même en-tête à deux étages et même pied de page que l'application (index.html).
const ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const CATS = [
  ['Tendances', '/tendances', '<path d="m3 17 6-6 4 4 8-9"/><path d="M15 6h6v6"/>'],
  ['Innovations', '/categorie/innovations', '<path d="M9 18h6M10 22h4"/><path d="M8.5 14.5A6 6 0 1 1 15.5 14.5c-.9.8-1.5 1.7-1.5 2.5h-4c0-.8-.6-1.7-1.5-2.5Z"/>'],
  ['High-Tech', '/categorie/high-tech', '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h6v6H9zM9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3"/>'],
  ['Sport &amp; Outdoor', '/categorie/sport-outdoor', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'],
  ['Maison &amp; Jardin', '/categorie/maison-jardin', '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>'],
  ['Beauté &amp; Santé', '/categorie/beaute-bienetre', '<path d="M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9Z"/>'],
  ['Auto &amp; Moto', '/categorie/auto-moto', '<circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/><path d="M5 17H3v-5l2-5h12l3 5v5h-1M9 17h6M3 12h18"/>'],
  ['Mode &amp; Accessoires', '/categorie/mode-vetements', '<path d="M16 4l3 3-3 3M8 4 5 7l3 3M8 4h8M6 8v13h12V8"/>'],
  ['Enfants', '/categorie/enfants-bebes', '<circle cx="12" cy="8" r="4"/><path d="M6 21v-2a6 6 0 0 1 12 0v2"/>'],
];

export const SITE_HEADER = `<header class="site-nav"><div class="nav-top"><div class="nav-inner">
<a class="logo" href="/" aria-label="HiFind, accueil">Hi<i>Find</i></a>
<form class="search" action="/" method="get" role="search"><input name="q" placeholder="Rechercher un produit, une marque…" aria-label="Rechercher dans le catalogue" autocomplete="off"><button aria-label="Lancer la recherche">${ico('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>')}</button></form>
<nav class="nav-actions" aria-label="Liens rapides"><a class="nav-act" href="/marchands">${ico('<path d="M3 9l1-5h16l1 5M4 9v11h16V9M9 20v-6h6v6"/>')}<span>Marchands</span></a><a class="nav-act" href="/baisses-de-prix">${ico('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>')}<span>Baisses de prix</span></a></nav>
</div></div>
<div class="nav-bar"><ul class="nav-cats">${CATS.map(([t, h, d]) => `<li><a class="nav-cat" href="${h}">${ico(d)}<span>${t}</span></a></li>`).join('')}</ul></div></header>`;

export const SITE_FOOTER = `<footer class="site-footer"><div class="footer-inner"><div><a class="logo" href="/">Hi<i>Find</i></a><p>Le comparateur de prix qui vous fait vraiment économiser. Les achats sont réalisés sur le site du marchand.</p></div><div><h3>Explorer</h3><a href="/tendances">Tendances</a><a href="/baisses-de-prix">Baisses de prix</a><a href="/marques">Marques</a><a href="/marchands">Marchands</a></div><div><h3>Légal</h3><a href="/mentions-legales.html">Mentions légales</a><a href="/cgu.html">CGU</a><a href="/confidentialite.html">Confidentialité</a></div></div><div class="footer-copy">© ${new Date().getFullYear()} HiFind · Comparaison indépendante</div></footer>`;

// Applique l'habillage commun à une page HTML déjà construite.
export function restyle(html) {
  if (typeof html !== 'string') return html;
  return html
    .replace(/<header>[\s\S]*?<\/header>/, SITE_HEADER)
    .replace(/<footer>[\s\S]*?<\/footer>/, SITE_FOOTER)
    .replace('</head>', '<link rel="stylesheet" href="/assets/hifind-pages.css"></head>');
}
