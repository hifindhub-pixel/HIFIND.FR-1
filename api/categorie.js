import { getPool, groupWithOffers, rankedCandidates } from './products.js';
import { diversify } from '../scripts/lib/market-trend.js';

export const SITE_URL = 'https://hifind.fr';
export const CATEGORY_META = {
  'innovations': { title:'Innovations', description:'Nouveautés technologiques, produits connectés, robotique et technologies émergentes' },
  'high-tech': { title:'High-Tech', description:'Smartphones, ordinateurs, audio, TV, gaming et accessoires tech' },
  'auto-moto': { title:'Auto & Moto', description:'Pneus, pièces, équipement et accessoires auto-moto' },
  'maison-jardin': { title:'Maison & Jardin', description:'Électroménager, bricolage, mobilier, décoration et jardin' },
  'mode-vetements': { title:'Mode & Vêtements', description:'Vêtements, chaussures, bagages et accessoires' },
  'beaute-bienetre': { title:'Beauté & Bien-être', description:'Parfums, soins, cosmétiques et hygiène' },
  'sante-nutrition': { title:'Santé & Nutrition', description:'Compléments alimentaires, matériel de santé et nutrition' },
  'enfants-bebes': { title:'Enfants & Bébés', description:'Jeux, jouets, puériculture et équipement pour enfants' },
  'sport-outdoor': { title:'Sport & Outdoor', description:'Équipement sportif, fitness et activités de plein air' },
  'animaux': { title:'Animalerie', description:'Alimentation, hygiène et accessoires pour animaux' },
  'alimentation-bio': { title:'Alimentation', description:'Épicerie, boissons et produits alimentaires' },
  'livres-bd': { title:'Livres & BD', description:'Livres, bandes dessinées, mangas et comics' },
  'autres': { title:'Autres produits', description:'Produits à découvrir dans le catalogue HiFind' },
};

const MULTI_VENDOR_WHERE = `
  p.ean IS NOT NULL AND p.status = 'enabled'
  AND p.program_id NOT LIKE '%darty%'
  AND EXISTS (
    SELECT 1 FROM products p2 WHERE p2.ean = p.ean
    AND p2.program_id != p.program_id AND p2.status = 'enabled'
  )
`;

export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]));
export const jsonLd = value => JSON.stringify(value).replace(/</g, '\\u003c');
const fmt = value => (Number(value) || 0).toLocaleString('fr-FR', { minimumFractionDigits:2, maximumFractionDigits:2 }) + ' €';
export const slugify = value => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

function productUrl(product) {
  return `/produit/${slugify(product.title) || 'produit'}-${encodeURIComponent(product.ean)}`;
}

export function productCard(product, rank = -1, page = 1) {
  const offers = product.ean_offers || [];
  const prices = offers.map(o => Number(o.price)).filter(p => p > 0).sort((a,b) => a-b);
  const low = prices[0] || Number(product.price) || 0;
  const high = prices.at(-1) || low;
  const count = Number(product.offers_count) || offers.length;
  const spread = high > low ? Math.round((1 - low / high) * 100) : 0;
  const type = product.product_type_label || 'Autres produits';
  const searchText = `${product.brand || ''} ${product.title || ''}`.toLowerCase();
  const image = product.image_url
    ? `<img src="/api/img?url=${encodeURIComponent(product.image_url)}" alt="${esc(product.title)}" loading="lazy" width="280" height="210" onload="if(this.naturalWidth&lt;=80&amp;&amp;this.naturalHeight&lt;=80){this.hidden=true;this.nextElementSibling.hidden=false}" onerror="this.hidden=true;this.nextElementSibling.hidden=false"><div class="no-image" hidden aria-label="Image indisponible"><span>HiFind</span><small>Image indisponible</small></div>`
    : '<div class="no-image" aria-label="Image indisponible"><span>HiFind</span><small>Image indisponible</small></div>';
  const badge = page === 1 && rank >= 0 && rank < 3
    ? '<span class="trend-badge">Tendance</span>'
    : (spread >= 20 ? `<span class="deal-badge">${spread} % d’écart</span>` : '');
  return `<a class="product" href="${esc(productUrl(product))}" data-title="${esc(searchText)}" data-brand="${esc(product.brand || '')}" data-type="${esc(type)}" data-price="${low}" data-offers="${count}" data-spread="${spread}" data-rank="${rank}">
    <div class="product-image">${image}${badge}</div>
    <div class="product-body">
      <h2>${esc(product.brand && !String(product.title).toLowerCase().startsWith(String(product.brand).toLowerCase()) ? product.brand + ' ' : '')}${esc(product.title)}</h2>
      ${product.description ? `<p class="specs">${esc(String(product.description).slice(0, 140))}</p>` : ''}
      <div class="offers-n">${count} marchand${count > 1 ? 's' : ''} comparé${count > 1 ? 's' : ''}${spread ? ` · ${spread} % d’écart` : ''}</div>
      <div class="price-row"><span>à partir de</span> <strong>${fmt(low)}</strong>${high > low ? `<small class="high">jusqu’à ${fmt(high)}</small>` : ''}</div>
      <div class="card-foot"><b>Détails du produit</b></div>
    </div>
  </a>`;
}

export function pageHtml({ category, products, total, page = 1, pages = 1 }) {
  const meta = CATEGORY_META[category];
  if (!meta) return null;
  const canonical = `${SITE_URL}/categorie/${category}${page > 1 ? `?page=${page}` : ''}`;
  const previous = page > 1 ? `${SITE_URL}/categorie/${category}${page > 2 ? `?page=${page - 1}` : ''}` : '';
  const next = page < pages ? `${SITE_URL}/categorie/${category}?page=${page + 1}` : '';
  const title = `${meta.title} : comparez les prix de ${total.toLocaleString('fr-FR')} produits | HiFind`;
  const description = `Comparez les prix de ${total.toLocaleString('fr-FR')} produits ${meta.description.toLowerCase()} chez plusieurs marchands sur HiFind.`;
  const types = new Map();
  products.forEach(p => {
    const key = p.product_type_label || 'Autres produits';
    types.set(key, (types.get(key) || 0) + 1);
  });
  const lows = products.map(p => {
    const prices = (p.ean_offers || []).map(o => Number(o.price)).filter(n => n > 0);
    return prices.length ? Math.min(...prices) : Number(p.price) || 0;
  }).filter(Boolean).sort((a,b) => a-b);
  const median = lows.length ? lows[Math.floor(lows.length / 2)] : 0;
  const merchants = new Set();
  const brands = new Set();
  let bestSpread = 0;
  products.forEach(p => {
    if (p.brand) brands.add(p.brand);
    const prices = (p.ean_offers || []).map(o => Number(o.price)).filter(n => n > 0);
    if (prices.length > 1) bestSpread = Math.max(bestSpread, Math.round((1 - Math.min(...prices) / Math.max(...prices)) * 100));
    (p.ean_offers || []).forEach(o => merchants.add(o.program_title || o.programs?.title || o.program_id || 'Marchand'));
  });
  const structured = {
    '@context':'https://schema.org', '@type':'CollectionPage', name:title, url:canonical, description,
    mainEntity:{ '@type':'ItemList', numberOfItems:products.length, itemListElement:products.map((p,i) => ({
      '@type':'ListItem', position:(page - 1) * 30 + i + 1, url:SITE_URL + productUrl(p), name:p.title
    }))}
  };
  const pagination = pages > 1 ? `<nav class="pagination" aria-label="Pagination">
    ${page > 1 ? `<a href="/categorie/${category}?page=${page-1}" rel="prev">← Précédent</a>` : '<span></span>'}
    <span>Page ${page.toLocaleString('fr-FR')} sur ${pages.toLocaleString('fr-FR')}</span>
    ${page < pages ? `<a href="/categorie/${category}?page=${page+1}" rel="next">Suivant →</a>` : '<span></span>'}
  </nav>` : '';
  const facetBrands = [...products.reduce((m, p) => p.brand ? m.set(p.brand, (m.get(p.brand) || 0) + 1) : m, new Map()).entries()].sort((a, b) => b[1] - a[1]);
  const sortedTypes = [...types.entries()].sort((a, b) => b[1] - a[1]);
  const minP = lows.length ? Math.floor(lows[0]) : 0;
  const maxP = lows.length ? Math.ceil(lows.at(-1)) : 0;
  const roundNice = n => n >= 100 ? Math.round(n / 10) * 10 : Math.round(n);
  const q = f => lows.length ? roundNice(lows[Math.min(lows.length - 1, Math.floor(lows.length * f))]) : 0;
  const cuts = [...new Set([q(.25), q(.5), q(.75)])].filter(v => v > minP && v < maxP);
  const bounds = [minP, ...cuts, maxP];
  const brackets = bounds.slice(0, -1).map((lo, i) => {
    const hi = bounds[i + 1], first = i === 0, last = i === bounds.length - 2;
    const n = lows.filter(v => (first || v >= lo) && (last || v < hi)).length;
    const label = first ? `moins de ${hi} €` : last ? `plus de ${lo} €` : `${lo} € – ${hi} €`;
    return { lo: first ? 0 : lo, hi: last ? 1e9 : hi, label, n };
  }).filter(b => b.n > 0);
  const limited = (name, entries, max) => {
    const rows = entries.map(([label, count], i) => `<label class="fopt${i >= max ? ' more' : ''}"${i >= max ? ' hidden' : ''}><input type="checkbox" data-facet="${name}" value="${esc(label)}"><i class="cb" aria-hidden="true"></i><span>${esc(label)}</span><em>${count}</em></label>`).join('');
    return rows + (entries.length > max ? `<button type="button" class="fmore" data-more="${name}">+ Voir tout (${entries.length})</button>` : '');
  };
  const checkList = (name, entries) => entries.map(([label, count]) => `<label class="fopt"><input type="checkbox" data-facet="${name}" value="${esc(label)}"><span>${esc(label)}</span><em>${count}</em></label>`).join('');
  return `<!doctype html><html lang="fr" data-theme="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${canonical}">${previous ? `<link rel="prev" href="${previous}">` : ''}${next ? `<link rel="next" href="${next}">` : ''}
<meta property="og:type" content="website"><meta property="og:image" content="https://hifind.fr/assets/hifind-og.png"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${canonical}">
<link rel="icon" href="/favicon.png"><script type="application/ld+json">${jsonLd(structured)}</script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Outfit:wght@900&family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,700;12..96,800&display=swap" rel="stylesheet">
<script>try{document.documentElement.setAttribute('data-theme',localStorage.getItem('hf_theme')||'dark')}catch(e){}</script>
<link rel="stylesheet" href="/assets/hifind-category.css?v=20261220k"><link rel="stylesheet" href="/assets/hifind-nav.css?v=20261220i">
</head><body>
<nav><div class="nav-inner">
<a class="nav-logo" href="/" aria-label="HiFind, accueil"><img class="logo-img" src="/assets/hifind-logo-dark.png" alt="HiFind" width="103" height="40"><img class="logo-img logo-light" src="/assets/hifind-logo-light.png" alt="" aria-hidden="true" width="103" height="40"></a>
<form class="nav-search" action="/" method="get" role="search"><input name="q" placeholder="Rechercher un produit..." aria-label="Rechercher dans le catalogue" autocomplete="off"><button aria-label="Rechercher"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button></form>
<ul class="nav-cats"><li><a class="nav-cat ${category==='tendances'?' active':''}" href="/tendances">Tendances</a></li><li><a class="nav-cat nav-innovation${category==='innovations'?' active':''}" href="/categorie/innovations">Innovations</a></li><li><a class="nav-cat ${category==='high-tech'?' active':''}" href="/categorie/high-tech">High-Tech</a></li><li><a class="nav-cat ${category==='sport-outdoor'?' active':''}" href="/categorie/sport-outdoor">Sport</a></li><li><a class="nav-cat ${category==='maison-jardin'?' active':''}" href="/categorie/maison-jardin">Maison &amp; Jardin</a></li><li><a class="nav-cat ${category==='beaute-bienetre'?' active':''}" href="/categorie/beaute-bienetre">Beauté &amp; Santé</a></li><li><a class="nav-cat ${category==='auto-moto'?' active':''}" href="/categorie/auto-moto">Auto &amp; Moto</a></li><li><details class="nav-menu"><summary class="nav-cat">Toutes les catégories</summary><div class="nav-menu-list"><a href="/categorie/innovations">Innovations</a><a href="/categorie/high-tech">High-Tech</a><a href="/categorie/sport-outdoor">Sport</a><a href="/categorie/maison-jardin">Maison &amp; Jardin</a><a href="/categorie/beaute-bienetre">Beauté &amp; Santé</a><a href="/categorie/auto-moto">Auto &amp; Moto</a><a href="/categorie/mode-vetements">Mode &amp; Accessoires</a><a href="/categorie/enfants-bebes">Enfants</a><a href="/categorie/livres-bd">Livres &amp; BD</a></div></details></li></ul>
<div class="nav-actions"><button id="themeBtn" aria-label="Changer de thème" title="Thème"><svg id="iconMoon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg><svg id="iconSun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/></svg></button></div>
</div></nav>
<main class="cp-wrap">
<div class="crumbs"><a href="/">Accueil</a> <span>/</span> ${esc(meta.title)}</div>
<header class="cp-head">
<div><h1>${esc(meta.title)} <small>${total.toLocaleString('fr-FR')} produits comparables</small></h1>
</header>
<div class="cp-layout">
<aside class="facets" id="facets" aria-label="Filtres">
<div class="facets-top"><strong>Filtres <span class="fcount" id="fCount" hidden>0</span></strong><button type="button" id="resetFilters">Tout effacer</button></div>
${sortedTypes.length > 1 ? `<div class="often"><h3>Souvent recherché</h3>${sortedTypes.slice(0, 3).map(([label, n]) => `<button type="button" class="often-card" data-often="${esc(label)}"><span>${esc(label)}</span><small>${n} produit${n > 1 ? 's' : ''}</small></button>`).join('')}</div>` : ''}
<details class="facet" open><summary>Prix</summary><div class="fbody">
<div class="dual" id="dual"><div class="dual-track"><i id="dualFill"></i></div><input type="range" id="rMin" min="${minP}" max="${maxP}" value="${minP}" step="1" aria-label="Prix minimum"><input type="range" id="rMax" min="${minP}" max="${maxP}" value="${maxP}" step="1" aria-label="Prix maximum"></div>
<div class="prange"><label class="pin"><input type="number" id="priceMin" min="0" placeholder="${minP}" aria-label="Prix minimum"><span>€</span></label><b>–</b><label class="pin"><input type="number" id="priceMax" min="0" placeholder="${maxP}" aria-label="Prix maximum"><span>€</span></label><button type="button" class="pgo" id="priceGo" aria-label="Appliquer le prix"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg></button></div>
${brackets.length > 1 ? `<div class="brackets">${brackets.map(b => `<label class="fopt"><input type="checkbox" data-bracket data-lo="${b.lo}" data-hi="${b.hi}"><i class="cb" aria-hidden="true"></i><span>${b.label}</span><em>${b.n}</em></label>`).join('')}</div>` : ''}
</div></details>
${sortedTypes.length > 1 ? `<details class="facet" open><summary>Type de produit</summary><div class="fbody">${limited('type', sortedTypes, 5)}</div></details>` : ''}
${facetBrands.length > 1 ? `<details class="facet" open><summary>Marque</summary><div class="fbody">${facetBrands.length > 6 ? `<div class="fsearch"><input type="search" id="brandSearch" placeholder="Rechercher une marque…" aria-label="Rechercher une marque"></div>` : ''}<div id="brandList">${limited('brand', facetBrands, 6)}</div></div></details>` : ''}
<details class="facet" open><summary>Marchands comparés</summary><div class="fbody"><label class="fopt"><input type="radio" name="minOffers" value="0" checked><i class="cb rd" aria-hidden="true"></i><span>Tous</span></label><label class="fopt"><input type="radio" name="minOffers" value="3"><i class="cb rd" aria-hidden="true"></i><span>3 marchands ou plus</span></label><label class="fopt"><input type="radio" name="minOffers" value="5"><i class="cb rd" aria-hidden="true"></i><span>5 marchands ou plus</span></label></div></details>
</aside>
<section class="results">
<div class="toolbar"><div><h2>Les produits qui attirent le plus d’intérêt</h2><p><span id="visibleCount">${products.length}</span> références sur cette page · prix et disponibilité susceptibles d’évoluer</p></div><div class="tools"><input class="local-search" id="catalogueSearch" type="search" placeholder="Filtrer cette sélection…" aria-label="Filtrer les produits"><select class="sort" id="catalogueSort" aria-label="Trier les produits"><option value="rank">Popularité</option><option value="price">Prix croissant</option><option value="priceDesc">Prix décroissant</option><option value="offers">Nombre de marchands</option><option value="spread">Écart de prix</option></select></div></div>
<div class="chips" id="activeChips" aria-live="polite"></div>
<div class="grid" id="productGrid">${products.map((product,index) => productCard(product,index,page)).join('')}</div><div class="empty" id="emptyState">Aucun produit ne correspond à ces filtres sur cette page.</div>${pagination}
</section></div></main>
<footer class="cp-footer"><div><a class="nav-logo" href="/"><img class="logo-img" src="/assets/hifind-logo-dark.png" alt="HiFind" width="103" height="40"><img class="logo-img logo-light" src="/assets/hifind-logo-light.png" alt="" aria-hidden="true" width="103" height="40"></a><p>© ${new Date().getFullYear()} HiFind · Comparaison indépendante. Les achats sont réalisés sur le site du marchand.</p></div><div class="flinks"><a href="/tendances">Tendances</a><a href="/baisses-de-prix">Baisses de prix</a><a href="/marques">Marques</a><a href="/marchands">Marchands</a><a href="/mentions-legales.html">Mentions légales</a><a href="/cgu.html">CGU</a></div></footer>
<script>(()=>{const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],grid=$('#productGrid'),cards=[...grid.querySelectorAll('.product')],search=$('#catalogueSearch'),sort=$('#catalogueSort'),count=$('#visibleCount'),empty=$('#emptyState'),pmin=$('#priceMin'),pmax=$('#priceMax'),rMin=$('#rMin'),rMax=$('#rMax'),fill=$('#dualFill'),chips=$('#activeChips'),fCount=$('#fCount');
const LO=+rMin.min,HI=+rMax.max;
const checked=n=>$$('input[data-facet="'+n+'"]:checked').map(i=>i.value);
const brs=()=>$$('input[data-bracket]:checked').map(i=>[+i.dataset.lo,+i.dataset.hi]);
const priceLo=()=>{const v=parseFloat(pmin.value);return isNaN(v)?null:v},priceHi=()=>{const v=parseFloat(pmax.value);return isNaN(v)?null:v};
function paintSlider(){const a=+rMin.value,b=+rMax.value,span=Math.max(1,HI-LO);fill.style.left=((a-LO)/span*100)+'%';fill.style.right=(100-(b-LO)/span*100)+'%'}
function render(){const q=search.value.trim().toLowerCase(),types=checked('type'),brands=checked('brand'),lo=priceLo(),hi=priceHi(),B=brs(),mo=+($('input[name=minOffers]:checked')||{value:0}).value;
let v=cards.filter(c=>{const pr=+c.dataset.price;return !c.dataset.broken&&(!types.length||types.includes(c.dataset.type))&&(!brands.length||brands.includes(c.dataset.brand))&&(lo===null||pr>=lo)&&(hi===null||pr<=hi)&&(!B.length||B.some(r=>pr>=r[0]&&pr<r[1]))&&+c.dataset.offers>=mo&&(!q||c.dataset.title.includes(q))});
const k=sort.value;v.sort((a,b)=>k==='price'?+a.dataset.price-+b.dataset.price:k==='priceDesc'?+b.dataset.price-+a.dataset.price:k==='offers'?+b.dataset.offers-+a.dataset.offers:k==='spread'?+b.dataset.spread-+a.dataset.spread:+a.dataset.rank-+b.dataset.rank);
cards.forEach(c=>c.hidden=true);v.forEach(c=>{c.hidden=false;grid.appendChild(c)});count.textContent=v.length;empty.style.display=v.length?'none':'block';paintSlider();renderChips()}
function renderChips(){const list=[];
$$('#facets input[data-facet]:checked').forEach(i=>list.push([i.value,()=>{i.checked=false}]));
$$('input[data-bracket]:checked').forEach(i=>list.push([i.closest('label').querySelector('span').textContent,()=>{i.checked=false}]));
const lo=priceLo(),hi=priceHi();if(lo!==null||hi!==null)list.push([(lo!==null?lo:LO)+' € – '+(hi!==null?hi:HI)+' €',()=>{pmin.value=pmax.value='';rMin.value=LO;rMax.value=HI}]);
const mo=+($('input[name=minOffers]:checked')||{value:0}).value;if(mo)list.push([mo+' marchands ou plus',()=>{$('input[name=minOffers][value="0"]').checked=true}]);
if(search.value.trim())list.push(['« '+search.value.trim()+' »',()=>{search.value=''}]);
chips.textContent='';list.forEach(([label,undo])=>{const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=label+' ';const x=document.createElement('span');x.setAttribute('aria-hidden','true');x.textContent='×';b.append(x);b.setAttribute('aria-label','Retirer le filtre '+label);b.addEventListener('click',()=>{undo();render()});chips.append(b)});
if(list.length){const c=document.createElement('button');c.type='button';c.className='chip clear';c.textContent='Tout effacer';c.addEventListener('click',reset);chips.append(c)}
fCount.hidden=!list.length;fCount.textContent=list.length}
function reset(){$$('#facets input[type=checkbox]').forEach(i=>i.checked=false);$('input[name=minOffers][value="0"]').checked=true;pmin.value=pmax.value=search.value='';rMin.value=LO;rMax.value=HI;sort.value='rank';render()}
rMin.addEventListener('input',()=>{if(+rMin.value>+rMax.value)rMin.value=rMax.value;pmin.value=+rMin.value>LO?rMin.value:'';render()});
rMax.addEventListener('input',()=>{if(+rMax.value<+rMin.value)rMax.value=rMin.value;pmax.value=+rMax.value<HI?rMax.value:'';render()});
[pmin,pmax].forEach(e=>e.addEventListener('input',()=>{const a=priceLo(),b=priceHi();rMin.value=a===null?LO:Math.min(Math.max(a,LO),HI);rMax.value=b===null?HI:Math.min(Math.max(b,LO),HI);render()}));
$$('#facets input[type=checkbox],#facets input[type=radio],#catalogueSearch,#catalogueSort').forEach(e=>{e.addEventListener('input',render);e.addEventListener('change',render)});
$$('.fmore').forEach(b=>b.addEventListener('click',()=>{const open=b.dataset.open!=='1';b.dataset.open=open?'1':'';b.parentElement.querySelectorAll('.fopt.more').forEach(l=>l.hidden=!open);b.textContent=open?'– Voir moins':'+ Voir tout'}));
const bs=$('#brandSearch');if(bs)bs.addEventListener('input',()=>{const t=bs.value.trim().toLowerCase();$$('#brandList .fopt').forEach(l=>{const m=!t||l.textContent.toLowerCase().includes(t);l.hidden=t?!m:l.classList.contains('more')&&$('#brandList .fmore').dataset.open!=='1'});$('#brandList .fmore').hidden=!!t});
$$('.often-card').forEach(b=>b.addEventListener('click',()=>{const i=$$('input[data-facet="type"]').find(x=>x.value===b.dataset.often);if(i){i.checked=!i.checked;render()}}));grid.addEventListener('error',e=>{const c=e.target.closest&&e.target.closest('.product');if(c){c.dataset.broken='1';render()}},true);grid.addEventListener('load',e=>{const i=e.target,c=i.closest&&i.closest('.product');if(c&&i.tagName==='IMG'&&i.naturalWidth<=80&&i.naturalHeight<=80){c.dataset.broken='1';render()}},true);cards.forEach(c=>{const i=c.querySelector('img');if(i&&i.complete&&(i.naturalWidth===0||(i.naturalWidth<=80&&i.naturalHeight<=80))){c.dataset.broken='1'}});$('#resetFilters').addEventListener('click',reset);const go=$('#priceGo');if(go)go.addEventListener('click',()=>{if(+rMin.value>LO)pmin.value=rMin.value;if(+rMax.value<HI)pmax.value=rMax.value;render()});
document.addEventListener('click',e=>{const m=$('.nav-menu');if(m&&!e.target.closest('.nav-menu'))m.open=false});document.addEventListener('keydown',e=>{if(e.key==='Escape'){const m=$('.nav-menu');if(m)m.open=false}});$('#themeBtn').addEventListener('click',()=>{const t=document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark';document.documentElement.setAttribute('data-theme',t);try{localStorage.setItem('hf_theme',t)}catch(e){}});if(matchMedia('(max-width:1000px)').matches)$$('#facets details').forEach(d=>d.open=false);paintSlider();})();</script></body></html>`;
}

export default async function handler(req, res) {
  const raw = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug;
  const category = String(raw || '').replace(/^\/+|\/+$/g, '');
  const meta = CATEGORY_META[category];
  if (!meta) return res.status(404).send('Catégorie introuvable');
  const page = Math.max(1, Math.min(parseInt(req.query.page, 10) || 1, 500));
  const limit = 30;
  const offset = (page - 1) * limit;
  const client = await getPool().connect();
  try {
    const candidates = await rankedCandidates(client, { category, limit: limit * 3, offset });
    const total = parseInt(candidates.rows[0]?.total_count || '0', 10);
    const pages = Math.max(1, Math.ceil(total / limit));
    if (page > pages) return res.status(404).send('Page de catégorie introuvable');
    let products = await groupWithOffers(client, candidates.rows);
    if (category !== 'innovations') products = products.filter(p => p.category === category);
    // Une fiche sans visuel n'a pas sa place dans une grille : on reprend l'image d'une autre offre, sinon on l'écarte.
    products = products.map(p => p.image_url ? p : { ...p, image_url: (p.ean_offers || []).map(o => o.image_url).find(Boolean) || null });
    const withImage = products.filter(p => p.image_url);
    if (withImage.length >= Math.min(limit, 12)) products = withImage;
    products = diversify(products).slice(0, limit);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
    return res.status(200).send(pageHtml({ category, products, total, page, pages }));
  } catch (error) {
    console.error('Category page error:', error.message);
    return res.status(500).send('Page momentanément indisponible');
  } finally {
    client.release();
  }
}
