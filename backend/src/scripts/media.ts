/**
 * One-off copy of the media folder (clips, frames, portraits, joins) from this machine to the server's volume,
 * through a private Supabase Storage bucket (uses SUPABASE_URL + SUPABASE_SECRET_KEY, no extra accounts).
 *
 *   On your machine:  npm run media -- pack          # tars MEDIA_DIR, uploads it, prints a 1-hour download link
 *   On the server:    node dist/scripts/media.js unpack '<link>'   # (inside `railway ssh`) extracts into MEDIA_DIR
 *   On your machine:  npm run media -- clean         # deletes everything uploaded
 *
 *   npm run media -- share <file>   # uploads any one file (e.g. the graph export) and prints a 1-hour link
 *
 * Export renders (media/exports) are skipped: they're rebuilt on demand.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';

const BUCKET = 'imastudio-transfer';
const OBJECT = 'media.tar.gz';
const [mode, link] = process.argv.slice(2);
const mediaDir = resolve(config.media.dir);

const run = (cmd: string, args: string[], stdin?: Readable) =>
  new Promise<void>((done, fail) => {
    const child = spawn(cmd, args, { stdio: [stdin ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
    if (stdin) stdin.pipe(child.stdin!);
    child.on('error', fail);
    child.on('exit', (code) => (code === 0 ? done() : fail(new Error(`${cmd} exited with ${code}`))));
  });

const storage = () => {
  if (!config.auth.supabaseUrl || !config.auth.secretKey) throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are needed');
  return createClient(config.auth.supabaseUrl, config.auth.secretKey, { auth: { persistSession: false } }).storage;
};

if (mode === 'pack') {
  const archive = join(tmpdir(), `imastudio-${OBJECT}`);
  // COPYFILE_DISABLE: keep macOS "._" metadata files out of the archive.
  process.env.COPYFILE_DISABLE = '1';
  await run('tar', ['-czf', archive, '--no-xattrs', '--exclude', './exports', '--exclude', '.DS_Store', '-C', mediaDir, '.']);
  console.log(`packed ${mediaDir} (${(statSync(archive).size / 1e6).toFixed(1)} MB)`);
  const s = storage();
  await s.createBucket(BUCKET, { public: false }).catch(() => undefined); // already exists: fine
  const up = await s.from(BUCKET).upload(OBJECT, readFileSync(archive), { contentType: 'application/gzip', upsert: true });
  if (up.error) throw new Error(`upload failed: ${up.error.message}`);
  const signed = await s.from(BUCKET).createSignedUrl(OBJECT, 3600);
  if (signed.error) throw new Error(`could not sign a link: ${signed.error.message}`);
  rmSync(archive);
  console.log(`\nuploaded. On the server (railway ssh), within an hour:\n\n  node dist/scripts/media.js unpack '${signed.data.signedUrl}'\n`);
} else if (mode === 'share' && link) {
  const name = basename(link);
  const s = storage();
  await s.createBucket(BUCKET, { public: false }).catch(() => undefined);
  const up = await s.from(BUCKET).upload(name, readFileSync(link), { upsert: true });
  if (up.error) throw new Error(`upload failed: ${up.error.message}`);
  const signed = await s.from(BUCKET).createSignedUrl(name, 3600);
  if (signed.error) throw new Error(`could not sign a link: ${signed.error.message}`);
  console.log(`uploaded ${name}; link (valid 1 hour):\n\n  ${signed.data.signedUrl}\n`);
} else if (mode === 'unpack' && link) {
  mkdirSync(mediaDir, { recursive: true });
  const res = await fetch(link);
  if (!res.ok || !res.body) throw new Error(`download failed: HTTP ${res.status}`);
  await run('tar', ['-xzf', '-', '-C', mediaDir], Readable.fromWeb(res.body as import('node:stream/web').ReadableStream));
  console.log(`extracted into ${mediaDir}`);
} else if (mode === 'clean') {
  const s = storage();
  const { data: files } = await s.from(BUCKET).list();
  if (files?.length) await s.from(BUCKET).remove(files.map((f) => f.name));
  const del = await s.deleteBucket(BUCKET);
  console.log(del.error ? `archive removed; bucket kept (${del.error.message})` : 'archive and bucket removed');
} else {
  console.error("usage: media.js pack | share <file> | unpack '<link>' | clean");
  process.exit(2);
}
