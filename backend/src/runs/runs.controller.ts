import { Body, Controller, Get, Param, Post, Query, Sse, type MessageEvent } from '@nestjs/common';
import { concat, defer, filter, from, map, mergeMap, type Observable } from 'rxjs';
import { RunsService } from './runs.service.js';
import { ExportService, parseExport } from './export.service.js';
import { RunEventsService } from '../events/run-events.service.js';
import { CurrentUser, type User } from '../auth/auth.js';

@Controller('runs')
export class RunsController {
  constructor(
    private readonly runs: RunsService,
    private readonly events: RunEventsService,
    private readonly exporter: ExportService,
  ) {}

  @Post()
  start(@CurrentUser() user: User, @Body() body: { idea: string; world?: string | null }) {
    return this.runs.start(user.id, body.idea, body.world);
  }

  /** `?world=` keeps one story's runs; `?limit=` up to 500 (default 50). */
  @Get()
  list(@CurrentUser() user: User, @Query('world') world?: string, @Query('limit') limit?: string) {
    return this.runs.list(user.id, { world, limit: Number(limit) || undefined });
  }

  @Get(':id')
  detail(@CurrentUser() user: User, @Param('id') id: string) {
    return this.runs.detail(user.id, id);
  }

  /** Human-in-the-loop: approve / edit / reject the script, or approve / redo first frames. */
  @Post(':id/decision')
  decide(@CurrentUser() user: User, @Param('id') id: string, @Body() body: unknown) {
    return this.runs.decide(user.id, id, body);
  }

  @Post(':id/retry')
  retry(@CurrentUser() user: User, @Param('id') id: string) {
    return this.runs.retry(user.id, id);
  }

  /** Stops a working run or one waiting for review; Resume (retry) continues it later. */
  @Post(':id/cancel')
  cancel(@CurrentUser() user: User, @Param('id') id: string) {
    return this.runs.cancel(user.id, id);
  }

  /** "Pause and review": reopen the script gate on a run Insights approved automatically. */
  @Post(':id/review-script')
  reviewScript(@CurrentUser() user: User, @Param('id') id: string) {
    return this.runs.reviewScript(user.id, id);
  }

  /** The finished episode as one file: resolution, and subtitles as a track, burned in, or both. */
  @Post(':id/export')
  async export(@CurrentUser() user: User, @Param('id') id: string, @Body() body: unknown) {
    const options = parseExport(body);
    await this.runs.owned(id, user.id);
    return this.exporter.export(user.id, id, options);
  }

  /** Live progress: replays history, then streams new events. EventSource sends the token as ?access_token=. */
  @Sse(':id/events')
  async stream(@CurrentUser() user: User, @Param('id') id: string): Promise<Observable<MessageEvent>> {
    await this.runs.owned(id, user.id);
    const history = defer(() => from(this.events.history(id))).pipe(mergeMap((rows) => from(rows)));
    const live = this.events.live.pipe(filter((e) => e.runId === id));
    return concat(history, live).pipe(map((e) => ({ data: e })));
  }
}
