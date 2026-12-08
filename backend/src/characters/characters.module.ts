import { Body, Controller, Get, Module, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { MediaModule } from '../media/media.module.js';
import { WorldsModule, WorldsService } from '../worlds/worlds.service.js';
import { CharactersService } from './characters.service.js';

const VoiceSchema = z.object({ voice: z.string().max(300) });
const TrainSchema = z.object({ keep: z.array(z.number().int().min(0)).default([]) });

/** Characters of one story world (`?world=<id>` on every call). */
@Controller('characters')
class CharactersController {
  constructor(
    private readonly characters: CharactersService,
    private readonly worlds: WorldsService,
  ) {}

  private async world(id: string) {
    return (await this.worlds.require(id)).id;
  }

  @Get()
  async list(@Query('world') world: string) {
    const [characters, prices] = await Promise.all([this.characters.list(await this.world(world)), this.characters.prices()]);
    return { characters, prices };
  }

  /** Paid (~$0.013): a batch of reference portraits from the character's KB description. */
  @Post(':name/portraits')
  async portraits(@Query('world') world: string, @Param('name') name: string) {
    return this.characters.generatePortraits(await this.world(world), name);
  }

  /** Free: the voice every clip uses for this character when built-in audio is on. */
  @Post(':name/voice')
  async voice(@Query('world') world: string, @Param('name') name: string, @Body() body: unknown) {
    return this.characters.saveVoice(await this.world(world), name, VoiceSchema.parse(body).voice);
  }

  /** Paid (~$2.50): trains a Soul ID on the kept portraits. */
  @Post(':name/train')
  async train(@Query('world') world: string, @Param('name') name: string, @Body() body: unknown) {
    return this.characters.train(await this.world(world), name, TrainSchema.parse(body ?? {}).keep);
  }
}

@Module({
  imports: [MediaModule, WorldsModule],
  providers: [CharactersService],
  controllers: [CharactersController],
  exports: [CharactersService],
})
export class CharactersModule {}
