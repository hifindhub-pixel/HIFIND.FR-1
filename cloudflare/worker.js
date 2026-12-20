// HiFind sur Cloudflare Workers.
// Reprend à l'identique les fonctions api/*.js (signature Vercel `(req, res)`) :
// ce fichier traduit Request/Response <-> req/res, reproduit les réécritures de
// vercel.json et met les réponses en cache au bord du réseau (plus de CPU ni de
// transfert facturés à chaque visite).

const API = {
  products: () => import('../api/products.js'),
  categorie: () => import('../api/categorie.js'),
  marchand: () => import('../api/marchand.js'),
  marchands: () => import('../api/marchands.js'),
  produit: () => import('../api/produit.js'),
  discovery: () => import('../api/discovery.js'),
  engagement: () => import('../api/engagement.js'),
  flights: () => import('../api/flights.js'),
  img: () => import('../api/img.js'),
  sitemap: () => import('../api/sitemap.js'),
};

const decode = (value) => { try { return decodeURIComponent(value); } catch { return value; } };

// Équivalent des "rewrites" de vercel.json → { handler, params }
function route(pathname) {
  let m;
  if (pathname.startsWith('/api/')) {
    const name = pathname.slice(5).replace(/\/$/, '');
    return Object.hasOwn(API, name) ? { handler: name, params: {} } : null;
  }
  if (pathname === '/tendances') return { handler: 'discovery', params: { pageType: 'tendances' } };
  if (pathname === '/baisses-de-prix') return { handler: 'discovery', params: { pageType: 'baisses-prix' } };
  if (pathname === '/marques') return { handler: 'discovery', params: { pageType: 'marques' } };
  if ((m = pathname.match(/^\/marque\/([^/]+)$/))) return { handler: 'discovery', params: { pageType: 'marque', slug: decode(m[1]) } };
  if (pathname === '/marchands') return { handler: 'marchands', params: {} };
  if ((m = pathname.match(/^\/marchand\/([^/]+)$/))) return { handler: 'marchand', params: { slug: decode(m[1]) } };
  if ((m = pathname.match(/^\/categorie\/([^/]+)$/))) return { handler: 'categorie', params: { slug: decode(m[1]) } };
  if ((m = pathname.match(/^\/produit\/(.+)$/))) return { handler: 'produit', params: { slug: decode(m[1]) } };
  if (pathname === '/sitemap.xml') return { handler: 'sitemap', params: {} };
  if ((m = pathname.match(/^\/sitemap-([^/]+)\.xml$/))) return { handler: 'sitemap', params: { part: decode(m[1]) } };
  return null;
}

async function buildReq(request, url, params) {
  const query = { ...params };
  for (const [key, value] of url.searchParams) {
    if (Object.hasOwn(params, key)) continue;
    if (key in query) query[key] = [].concat(query[key], value);
    else query[key] = value;
  }
  const headers = {};
  request.headers.forEach((value, key) => { headers[key] = value; });
  let body;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const text = await request.text();
    const type = headers['content-type'] || '';
    if (type.includes('json')) { try { body = JSON.parse(text); } catch { body = {}; } }
    else if (type.includes('x-www-form-urlencoded')) body = Object.fromEntries(new URLSearchParams(text));
    else body = text;
  }
  return { method: request.method, url: url.pathname + url.search, query, headers, body };
}

function makeRes() {
  const state = { status: 200, headers: new Headers(), body: null, done: false };
  const res = {
    state,
    status(code) { state.status = code; return res; },
    setHeader(name, value) { state.headers.set(name, Array.isArray(value) ? value.join(', ') : String(value)); return res; },
    getHeader(name) { return state.headers.get(name) ?? undefined; },
    removeHeader(name) { state.headers.delete(name); return res; },
    writeHead(code, headers = {}) { state.status = code; for (const [k, v] of Object.entries(headers)) res.setHeader(k, v); return res; },
    json(data) {
      if (!state.headers.has('content-type')) state.headers.set('content-type', 'application/json; charset=utf-8');
      state.body = JSON.stringify(data); state.done = true; return res;
    },
    send(data) {
      if (data !== null && typeof data === 'object' && !(data instanceof Uint8Array) && !(data instanceof ArrayBuffer)) return res.json(data);
      if (!state.headers.has('content-type')) {
        state.headers.set('content-type', typeof data === 'string' ? 'text/html; charset=utf-8' : 'application/octet-stream');
      }
      state.body = data ?? null; state.done = true; return res;
    },
    end(data) { if (data !== undefined) state.body = data; state.done = true; return res; },
    redirect(a, b) {
      const [code, location] = typeof a === 'number' ? [a, b] : [307, a];
      state.status = code; state.headers.set('location', location); state.done = true; return res;
    },
  };
  return res;
}

function cacheable(response) {
  if (response.status !== 200) return false;
  const cc = response.headers.get('cache-control') || '';
  if (/no-store|private|no-cache/i.test(cc)) return false;
  return /s-maxage=([1-9]\d*)|(?:^|[ ,])max-age=([1-9]\d*)/i.test(cc);
}

// Durée de garde au bord du réseau. Les prix changent une fois par jour (synchronisation),
// donc 30 min à 1 h suffit largement ; les images : 7 jours.
function edgeTtl(handler, response) {
  const declared = Number((/s-maxage=(\d+)/i.exec(response.headers.get('cache-control') || '') || [])[1] || 0);
  const minimum = handler === 'img' ? 604800 : handler === 'sitemap' ? 21600 : 1800;
  return Math.max(declared, minimum);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const matched = route(url.pathname);
    if (!matched) return env.ASSETS.fetch(request);

    // Les modules api/* lisent process.env au chargement : on y copie les secrets avant tout import.
    for (const [key, value] of Object.entries(env)) {
      if (typeof value === 'string') process.env[key] = value;
    }

    const isApi = url.pathname.startsWith('/api/');
    const keyUrl = new URL(url.toString());
    keyUrl.searchParams.sort();
    const cacheKey = new Request(keyUrl.toString(), { method: 'GET' });
    const cache = caches.default;
    if (request.method === 'GET') {
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
    }

    if (request.method === 'OPTIONS' && isApi && matched.handler !== 'engagement') {
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' } });
    }

    let response;
    try {
      const mod = await API[matched.handler]();
      const req = await buildReq(request, url, matched.params);
      const res = makeRes();
      await mod.default(req, res);
      const { status, headers, body } = res.state;
      if (isApi) {
        headers.set('Access-Control-Allow-Origin', '*');
        if (!headers.has('cache-control')) headers.set('Cache-Control', 'public, s-maxage=300');
      }
      headers.set('Content-Security-Policy', "img-src 'self' data: https://www.google.com https://*.gstatic.com https://images.unsplash.com https://www.hiflight.fr;");
      const noBody = status === 204 || status === 304 || request.method === 'HEAD';
      response = new Response(noBody ? null : body, { status, headers });
    } catch (error) {
      console.error('Worker error:', matched.handler, error && error.message);
      response = new Response(JSON.stringify({ error: 'Service momentanément indisponible' }), {
        status: 500, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }

    if (request.method === 'GET' && cacheable(response)) {
      const stored = new Response(response.clone().body, response);
      stored.headers.set('Cache-Control', 'public, max-age=0, s-maxage=' + edgeTtl(matched.handler, response));
      ctx.waitUntil(cache.put(cacheKey, stored));
    }
    return response;
  },
};
