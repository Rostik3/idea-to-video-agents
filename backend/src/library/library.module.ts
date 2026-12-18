import { Body, Controller, Get, Module, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { MediaModule } from '../media/media.module.js';
import { LibraryService } from './library.service.js';
import { CurrentUser, type User } from '../auth/auth.js';

const ClipIdsSchema = z.object({ clipIds: z.array(z.number().int()) });
const JoinSchema = ClipIdsSchema.extend({ title: z.string().default(''), subtitles: z.boolean().default(false) });

@Controller()
class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @Get('clips')
  clips(@CurrentUser() user: User, @Query('runId') runId?: string) {
    return this.library.listClips(user.id, runId);
  }

  /** Live check while the user picks clips: compatible?, why not, and QC warnings. */
  @Post('joins/check')
  check(@CurrentUser() user: User, @Body() body: unknown) {
    return this.library.check(user.id, ClipIdsSchema.parse(body).clipIds);
  }

  @Post('joins')
  join(@CurrentUser() user: User, @Body() body: unknown) {
    const { clipIds, title, subtitles } = JoinSchema.parse(body);
    return this.library.join(user.id, clipIds, title, subtitles);
  }

  @Get('joins')
  joins(@CurrentUser() user: User) {
    return this.library.listJoins(user.id);
  }
}

@Module({ imports: [MediaModule], providers: [LibraryService], controllers: [LibraryController], exports: [LibraryService] })
export class LibraryModule {}
