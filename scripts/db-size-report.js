// scripts/db-size-report.js
//
// Diagnostic en LECTURE SEULE de l'occupation de la base Neon : taille
// totale, puis tables et index les plus lourds, avec les lignes mortes
// (place libérée par les DELETE mais pas encore rendue). Fonctionne même
// quand la base a atteint sa limite, puisqu'il n'écrit rien.
//
// Usage : NEON_URL=... node scripts/db-size-report.js

import { appendFile } from 'node:fs/promises';
import pkg from 'pg';
const { Client } = pkg;

if (!process.env.NEON_URL) throw new Error('NEON_URL manquant');
const client = new Client({ connectionString: process.env.NEON_URL, statement_timeout: 60000 });
const mb = b => (Number(b) / 1048576).toFixed(1) + ' Mo';

await client.connect();
try {
  const db = (await client.query('SELECT pg_database_size(current_database()) AS bytes')).rows[0];
  const tables = (await client.query(`
    SELECT relname AS name,
      pg_total_relation_size(relid) AS total, pg_relation_size(relid) AS data,
      pg_indexes_size(relid) AS indexes,
      n_live_tup AS live, n_dead_tup AS dead,
      last_autovacuum, last_vacuum
    FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC LIMIT 20`)).rows;
  const indexes = (await client.query(`
    SELECT indexrelname AS name, relname AS tbl, pg_relation_size(indexrelid) AS size, idx_scan AS scans
    FROM pg_stat_user_indexes ORDER BY pg_relation_size(indexrelid) DESC LIMIT 15`)).rows;

  const lines = [`# Occupation de la base : ${mb(db.bytes)}`, '',
    '| Table | Total | Données | Index | Lignes vivantes | Lignes mortes | Dernier vacuum |',
    '|---|---:|---:|---:|---:|---:|---|'];
  for (const t of tables) {
    const vac = t.last_autovacuum || t.last_vacuum;
    lines.push(`| ${t.name} | ${mb(t.total)} | ${mb(t.data)} | ${mb(t.indexes)} | ${Number(t.live).toLocaleString('fr-FR')} | ${Number(t.dead).toLocaleString('fr-FR')} | ${vac ? new Date(vac).toISOString().slice(0, 10) : 'jamais'} |`);
  }
  lines.push('', '## Index les plus lourds', '', '| Index | Table | Taille | Utilisations |', '|---|---|---:|---:|');
  for (const i of indexes) lines.push(`| ${i.name} | ${i.tbl} | ${mb(i.size)} | ${Number(i.scans).toLocaleString('fr-FR')} |`);
  const report = lines.join('\n') + '\n';
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
} finally {
  await client.end();
}
