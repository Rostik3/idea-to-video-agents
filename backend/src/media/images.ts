import { writeFile } from 'node:fs/promises';
import { relative, resolve } from 'node:path';
import { config } from '../config.js';

const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/** Downloads a Higgsfield-hosted image next to `base` (extension from its content type) and returns the local path. */
export async function downloadImage(remoteUrl: string, base: string) {
  const res = await fetch(remoteUrl);
  if (!res.ok) throw new Error(`Image download failed: HTTP ${res.status}`);
  const path = `${base}.${EXTENSIONS[res.headers.get('content-type') ?? ''] ?? 'png'}`;
  await writeFile(path, Buffer.from(await res.arrayBuffer()));
  return path;
}

/** Public URL of a file under MEDIA_DIR (served by main.ts at /media). */
export const mediaUrl = (filePath: string) => `/media/${relative(resolve(config.media.dir), filePath).split('\\').join('/')}`;
