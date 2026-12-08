import { Body, Controller, Get, Param, Post, Sse, type MessageEvent } from '@nestjs/common';
import { concat, defer, filter, from, map, mergeMap, type Observable } from 'rxjs';
import { RunsService } from './runs.service.js';
import { RunEventsService } from '../events/run-events.service.js';

@Controller('runs')
export class RunsController {
  constructor(
    private readonly runs: RunsService,
    private readonly events: RunEventsService,
  ) {}

  @Post()
  start(@Body() body: { idea: string; world?: string | null }) {
    return this.runs.start(body.idea, body.world);
  }

  @Get()
  list() {
    return this.runs.list();
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.runs.detail(id);
  }

  /** Human-in-the-loop: approve / edit / reject the script, or approve / redo first frames. */
  @Post(':id/decision')
  decide(@Param('id') id: string, @Body() body: unknown) {
    return this.runs.decide(id, body);
  }

  @Post(':id/retry')
  retry(@Param('id') id: string) {
    return this.runs.retry(id);
  }

  /** Live progress: replays history, then streams new events. */
  @Sse(':id/events')
  stream(@Param('id') id: string): Observable<MessageEvent> {
    const history = defer(() => from(this.events.history(id))).pipe(mergeMap((rows) => from(rows)));
    const live = this.events.live.pipe(filter((e) => e.runId === id));
    return concat(history, live).pipe(map((e) => ({ data: e })));
  }
}
