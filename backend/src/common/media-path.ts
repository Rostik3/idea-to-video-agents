import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { config } from '../config.js';

/**
 * A media file's path on this machine. Paths saved in the database and in run state are absolute
 * (e.g. /Users/me/.../backend/media/runs/<id>/shot.mp4 from a laptop), so they go stale when the media folder
 * moves (a new machine, a server's volume). A stale path is re-rooted at MEDIA_DIR from its "/media/" segment.
 * Returns null when the file isn't here.
 */
export function onDisk(path: string | null | undefined): string | null {
  if (!path) return null;
  if (existsSync(path)) return path;
  const at = path.replace(/\\/g, '/').lastIndexOf('/media/');
  if (at < 0) return null;
  const moved = join(resolve(config.media.dir), path.replace(/\\/g, '/').slice(at + '/media/'.length));
  return existsSync(moved) ? moved : null;
}
