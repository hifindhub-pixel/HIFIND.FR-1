// Prépare cloudflare/public : uniquement les fichiers destinés au navigateur.
import { cpSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'cloudflare', 'public');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const name of ['index.html', 'cgu.html', 'confidentialite.html', 'mentions-legales.html', 'favicon.png', 'robots.txt']) {
  if (existsSync(path.join(root, name))) cpSync(path.join(root, name), path.join(out, name));
}
cpSync(path.join(root, 'assets'), path.join(out, 'assets'), { recursive: true });

// Même politique de sécurité que vercel.json
writeFileSync(path.join(out, '_headers'),
`/*
  Content-Security-Policy: img-src 'self' data: https://www.google.com https://*.gstatic.com https://images.unsplash.com https://www.hiflight.fr;
/assets/*
  Cache-Control: public, max-age=3600
`);
console.log('cloudflare/public prêt');
