import { Body, Controller, Get, Module, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { MediaModule } from '../media/media.module.js';
import { LibraryService } from './library.service.js';

const ClipIdsSchema = z.object({ clipIds: z.array(z.number().int()) });
const JoinSchema = ClipIdsSchema.extend({ title: z.string().default(''), subtitles: z.boolean().default(false) });

@Controller()
class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @Get('clips')
  clips(@Query('runId') runId?: string) {
    return this.library.listClips(runId);
  }

  /** Live check while the user picks clips: compatible?, why not, and QC warnings. */
  @Post('joins/check')
  check(@Body() body: unknown) {
    return this.library.check(ClipIdsSchema.parse(body).clipIds);
  }

  @Post('joins')
  join(@Body() body: unknown) {
    const { clipIds, title, subtitles } = JoinSchema.parse(body);
    return this.library.join(clipIds, title, subtitles);
  }

  @Get('joins')
  joins() {
    return this.library.listJoins();
  }
}

@Module({ imports: [MediaModule], providers: [LibraryService], controllers: [LibraryController], exports: [LibraryService] })
export class LibraryModule {}
