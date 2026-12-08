import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import neo4j from 'neo4j-driver';
import { config } from '../config.js';
import { withSpan } from '../tracing.js';
import { SEED_WORLD } from '../worlds/worlds.service.js';

export interface GraphFact {
  source: string;
  relation: string;
  target: string;
}

@Injectable()
export class GraphService implements OnModuleInit, OnModuleDestroy {
  private readonly driver = neo4j.driver(config.neo4j.url, neo4j.auth.basic(config.neo4j.user, config.neo4j.password));

  private async run<T = Record<string, unknown>>(cypher: string, params: Record<string, unknown> = {}) {
    return withSpan('neo4j.query', { 'db.statement': cypher.slice(0, 120) }, async () => {
      const session = this.driver.session();
      try {
        const result = await session.run(cypher, params);
        return result.records.map((r) => r.toObject() as T);
      } finally {
        await session.close();
      }
    });
  }

  /** Graph nodes created before worlds existed belong to the seeded series; index lookups by (world, name). */
  async onModuleInit() {
    await this.run(`CREATE INDEX entity_world_name IF NOT EXISTS FOR (e:Entity) ON (e.world, e.name)`);
    await this.run(`MATCH (n) WHERE (n:Entity OR n:Document OR n:Episode) AND n.world IS NULL SET n.world = $world`, { world: SEED_WORLD });
  }

  // Every entity is keyed by (world, name): two stories can each have their own "Max".
  upsertEntity(world: string, name: string, type: string, description: string) {
    return this.run(
      `MERGE (e:Entity {world: $world, name: $name})
       SET e.type = $type, e.description = CASE WHEN size($description) > size(coalesce(e.description, '')) THEN $description ELSE e.description END`,
      { world, name, type, description },
    );
  }

  upsertRelation(world: string, source: string, relation: string, target: string, provenance: string) {
    const rel = relation.toUpperCase().replace(/[^A-Z_]/g, '_') || 'RELATED_TO';
    // Relationship types can't be parameterised in Cypher; store the verb as a property on one rel type.
    return this.run(
      `MATCH (a:Entity {world: $world, name: $source}), (b:Entity {world: $world, name: $target})
       MERGE (a)-[r:REL {type: $rel}]->(b)
       SET r.provenance = $provenance`,
      { world, source, target, rel, provenance },
    );
  }

  linkToDocument(world: string, entity: string, documentId: number, title: string) {
    return this.run(
      `MERGE (d:Document {id: $documentId}) SET d.title = $title, d.world = $world
       WITH d MATCH (e:Entity {world: $world, name: $entity}) MERGE (e)-[:MENTIONED_IN]->(d)`,
      { world, entity, documentId, title },
    );
  }

  linkToEpisode(world: string, entity: string, runId: string, title: string) {
    return this.run(
      `MERGE (ep:Episode {runId: $runId}) SET ep.title = $title, ep.world = $world
       WITH ep MATCH (e:Entity {world: $world, name: $entity}) MERGE (e)-[:APPEARED_IN]->(ep)`,
      { world, entity, runId, title },
    );
  }

  /** Removes one world's entities and documents from the graph (the seed script re-creates its world). */
  clear(world: string) {
    return this.run(`MATCH (n) WHERE (n:Entity OR n:Document) AND n.world = $world DETACH DELETE n`, { world });
  }

  /** GraphRAG expansion: 1-hop neighbourhood of the given entities as readable facts. */
  async neighbourhood(world: string, names: string[]): Promise<GraphFact[]> {
    if (names.length === 0) return [];
    return this.run<GraphFact>(
      `MATCH (a:Entity {world: $world})-[r:REL]-(b:Entity) WHERE a.name IN $names
       RETURN DISTINCT startNode(r).name AS source, r.type AS relation, endNode(r).name AS target LIMIT 40`,
      { world, names },
    );
  }

  async entity(world: string, name: string) {
    const [node] = await this.run<{ name: string; type: string; description: string }>(
      `MATCH (e:Entity {world: $world, name: $name}) RETURN e.name AS name, e.type AS type, e.description AS description`,
      { world, name },
    );
    if (!node) return null;
    return { ...node, facts: await this.neighbourhood(world, [name]) };
  }

  /** One world's graph for the UI. */
  async snapshot(world: string) {
    const nodes = await this.run<{ id: string; type: string; description: string }>(
      `MATCH (e:Entity {world: $world}) RETURN e.name AS id, e.type AS type, e.description AS description`,
      { world },
    );
    const links = await this.run<{ source: string; target: string; relation: string }>(
      `MATCH (a:Entity {world: $world})-[r:REL]->(b:Entity) RETURN a.name AS source, b.name AS target, r.type AS relation`,
      { world },
    );
    return { nodes, links };
  }

  async onModuleDestroy() {
    await this.driver.close();
  }
}
