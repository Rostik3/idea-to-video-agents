/**
 * Copies the knowledge graph between Neo4j instances as a JSON file (works with any Neo4j, no admin tools).
 *
 *   npm run graph -- export graph.json      # reads NEO4J_URL / NEO4J_USER / NEO4J_PASSWORD
 *   npm run graph -- import graph.json      # into an EMPTY database; refuses if it already has nodes
 *   node dist/scripts/graph.js import '<https link>'   # same, from a link (see `media share` in media.ts)
 *
 * Every node (labels + properties) and relationship (type + properties) is copied as is.
 * Indexes are recreated by the API on boot (GraphService.onModuleInit).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import neo4j, { type Session } from 'neo4j-driver';
import { config } from '../config.js';

interface NodeRow { id: string; labels: string[]; props: Record<string, unknown> }
interface RelRow { from: string; to: string; type: string; props: Record<string, unknown> }
interface Dump { exportedAt: string; nodes: NodeRow[]; rels: RelRow[] }

const [mode, file] = process.argv.slice(2);
if (!['export', 'import'].includes(mode) || !file) {
  console.error('usage: graph.js export <file.json> | import <file.json | https link>');
  process.exit(2);
}

const BATCH = 500;
const safeName = (s: string) => `\`${s.replace(/`/g, '``')}\``;
/** Neo4j integers come back as {low, high}; numbers in this graph are small, so plain JS numbers are fine. */
const plain = (v: unknown): unknown =>
  neo4j.isInt(v) ? (v as neo4j.Integer).toNumber() : Array.isArray(v) ? v.map(plain) : v;
const plainProps = (p: Record<string, unknown>) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, plain(v)]));

const driver = neo4j.driver(config.neo4j.url, neo4j.auth.basic(config.neo4j.user, config.neo4j.password));
const session: Session = driver.session();
try {
  if (mode === 'export') {
    const nodes = (await session.run('MATCH (n) RETURN elementId(n) AS id, labels(n) AS labels, properties(n) AS props')).records.map(
      (r) => ({ id: r.get('id'), labels: r.get('labels'), props: plainProps(r.get('props')) }) as NodeRow,
    );
    const rels = (
      await session.run('MATCH (a)-[r]->(b) RETURN elementId(a) AS from, elementId(b) AS to, type(r) AS type, properties(r) AS props')
    ).records.map((r) => ({ from: r.get('from'), to: r.get('to'), type: r.get('type'), props: plainProps(r.get('props')) }) as RelRow);
    const dump: Dump = { exportedAt: new Date().toISOString(), nodes, rels };
    writeFileSync(file, JSON.stringify(dump));
    console.log(`exported ${nodes.length} nodes and ${rels.length} relationships from ${config.neo4j.url} to ${file}`);
  } else {
    const text = /^https?:\/\//.test(file)
      ? await fetch(file).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`download failed: HTTP ${r.status}`))))
      : readFileSync(file, 'utf8');
    const dump = JSON.parse(text) as Dump;
    const existing = (await session.run('MATCH (n) RETURN count(n) AS n')).records[0].get('n');
    if (plain(existing) !== 0) throw new Error(`${config.neo4j.url} already has ${plain(existing)} nodes; import only into an empty database`);

    // Nodes are grouped by label set (labels can't be parameters) and tagged with their old id to wire relationships.
    const byLabels = new Map<string, NodeRow[]>();
    for (const n of dump.nodes) byLabels.set(n.labels.join(':'), [...(byLabels.get(n.labels.join(':')) ?? []), n]);
    for (const [key, rows] of byLabels) {
      const labels = key ? `:${key.split(':').map(safeName).join(':')}` : '';
      for (let i = 0; i < rows.length; i += BATCH) {
        await session.run(`UNWIND $rows AS row CREATE (n${labels}) SET n = row.props, n.__import_id = row.id`, {
          rows: rows.slice(i, i + BATCH).map((r) => ({ id: r.id, props: r.props })),
        });
      }
    }
    await session.run('CREATE INDEX import_id IF NOT EXISTS FOR (n:Entity) ON (n.__import_id)');

    const byType = new Map<string, RelRow[]>();
    for (const r of dump.rels) byType.set(r.type, [...(byType.get(r.type) ?? []), r]);
    for (const [type, rows] of byType) {
      for (let i = 0; i < rows.length; i += BATCH) {
        await session.run(
          `UNWIND $rows AS row
           MATCH (a {__import_id: row.from}), (b {__import_id: row.to})
           CREATE (a)-[r:${safeName(type)}]->(b) SET r = row.props`,
          { rows: rows.slice(i, i + BATCH) },
        );
      }
    }
    await session.run('MATCH (n) WHERE n.__import_id IS NOT NULL REMOVE n.__import_id');
    await session.run('DROP INDEX import_id IF EXISTS');
    const counts = (await session.run('MATCH (n) WITH count(n) AS nodes OPTIONAL MATCH ()-[r]->() RETURN nodes, count(r) AS rels')).records[0];
    console.log(`imported into ${config.neo4j.url}: ${plain(counts.get('nodes'))} nodes, ${plain(counts.get('rels'))} relationships (file had ${dump.nodes.length} / ${dump.rels.length})`);
  }
} finally {
  await session.close();
  await driver.close();
}
