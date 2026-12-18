import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { KnowledgeService } from './knowledge.service.js';
import { HybridSearchService } from './hybrid-search.service.js';
import { GraphService } from './graph.service.js';
import { WorldsService } from '../worlds/worlds.service.js';
import { CurrentUser, type User } from '../auth/auth.js';

/** The knowledge base for people (the UI). Every call names the story world it works in (`world`). */
@Controller('knowledge')
export class KnowledgeController {
  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly search: HybridSearchService,
    private readonly graph: GraphService,
    private readonly worlds: WorldsService,
  ) {}

  @Post('documents')
  async ingest(@CurrentUser() user: User, @Body() body: { world: string; title: string; content: string; department?: string }) {
    const world = await this.worlds.require(body.world, user.id);
    return this.knowledge.ingest(world.id, body.title, body.content, body.department);
  }

  @Get('documents')
  async documents(@CurrentUser() user: User, @Query('world') world: string) {
    return this.knowledge.listDocuments((await this.worlds.require(world, user.id)).id);
  }

  @Get('entities')
  async entities(@CurrentUser() user: User, @Query('world') world: string) {
    return this.knowledge.listEntities((await this.worlds.require(world, user.id)).id);
  }

  @Get('entities/:name')
  async entity(@CurrentUser() user: User, @Query('world') world: string, @Param('name') name: string) {
    return this.graph.entity((await this.worlds.require(world, user.id)).id, name);
  }

  @Get('search')
  async query(@CurrentUser() user: User, @Query('world') world: string, @Query('q') q: string, @Query('k') k?: string) {
    return this.search.search((await this.worlds.require(world, user.id)).id, q, k ? Number(k) : 5);
  }

  @Get('graph')
  async snapshot(@CurrentUser() user: User, @Query('world') world: string) {
    return this.graph.snapshot((await this.worlds.require(world, user.id)).id);
  }
}
