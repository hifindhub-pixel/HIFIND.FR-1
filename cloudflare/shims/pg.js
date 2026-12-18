// Remplace `pg` sur Cloudflare Workers (alias dans wrangler.jsonc).
// Un Worker ne peut pas réutiliser une connexion ouverte par une requête
// précédente : chaque connect() ouvre donc une connexion Neon neuve (WebSocket)
// et release() la ferme. L'API (connect / query / release) reste celle de `pg`,
// ce qui laisse api/*.js inchangé.
import { Client } from '@neondatabase/serverless';

export class Pool {
  constructor(config = {}) { this.connectionString = config.connectionString; }
  async connect() {
    const client = new Client({ connectionString: this.connectionString });
    await client.connect();
    let closed = false;
    client.release = () => {
      if (closed) return;
      closed = true;
      client.end().catch(() => {});
    };
    return client;
  }
  async query(...args) {
    const client = await this.connect();
    try { return await client.query(...args); } finally { client.release(); }
  }
  on() { return this; }
  async end() {}
}

export default { Pool, Client };
