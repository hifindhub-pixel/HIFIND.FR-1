// Remplace `node:dns` : résolution via DNS-over-HTTPS de Cloudflare.
// Sert uniquement à la protection anti-SSRF de api/img.js (refuser les
// adresses privées avant de télécharger une image).
async function doh(name, type) {
  const response = await fetch(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
    { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(4000) }
  );
  if (!response.ok) throw new Error('DNS ' + response.status);
  const json = await response.json();
  const wanted = type === 'A' ? 1 : 28;
  return (json.Answer || []).filter(a => a.type === wanted).map(a => a.data);
}

export async function lookup(hostname) {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return { address: hostname, family: 4 };
  if (hostname.includes(':')) return { address: hostname.replace(/^\[|\]$/g, ''), family: 6 };
  const [v4, v6] = await Promise.all([doh(hostname, 'A').catch(() => []), doh(hostname, 'AAAA').catch(() => [])]);
  // Si l'une des familles pointe vers une adresse privée, on la renvoie en premier : refus par prudence.
  const all = [...v4.map(address => ({ address, family: 4 })), ...v6.map(address => ({ address, family: 6 }))];
  if (!all.length) throw new Error('ENOTFOUND');
  return all[0];
}

export const promises = { lookup };
export default { lookup, promises };
