import { Controller, Get, Module, Query } from '@nestjs/common';
import { MemoryService } from './memory.service.js';
import { WorldsModule, WorldsService } from '../worlds/worlds.service.js';

@Controller('memory')
class MemoryController {
  constructor(
    private readonly memory: MemoryService,
    private readonly worlds: WorldsService,
  ) {}

  @Get()
  async list(@Query('world') world: string) {
    return this.memory.list((await this.worlds.require(world)).id);
  }
}

@Module({ imports: [WorldsModule], providers: [MemoryService], controllers: [MemoryController], exports: [MemoryService] })
export class MemoryModule {}
