// Sunset Strikers — a 5-a-side arcade soccer game for the make.fun
// "Best Soccer Game" bounty (best-soccer-game-20261207-1600). Win the Sunset
// Cup: quarter-final, semi-final and final against named opponents, with the
// cup stage saved between visits. Pick from four rated teams with named
// squads, three formations, three tactics and a venue (day/sunset/night,
// clear/rain); two-minute matches with real ball physics, set pieces,
// stamina, through balls, player switching, goal replays, a live xG/momentum
// HUD and a full-time Match Centre (named scorers, man of the match, momentum
// graph, stat bars, shot map). The game is this directory's game/ folder,
// folder, plain static files a desktop browser loads offline (game/index.html and
// its ES modules, no library and no network request), and this program hands it
// in: it copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json, the summary the judge reads, with the vendored make.fun
// library. Put 3 or 4 PNG or JPEG screenshots in screenshots/ (the first by name
// is the cover) and run it.
//
// Run it: `node main.ts` writes the dossier (outside the grader's container,
// MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// ). Preview it: `node main.ts --serve` serves game/ on http://localhost:8080
// with a /healthz endpoint and one JSON log line per request; --port and --host
// move it, --out-dir redirects the dossier build.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';

// ---- Sunset Strikers preview server (agent-written for this entry) ----
//
// `node main.ts --serve` serves game/ on localhost so the match can be played
// and screenshotted without a separate server file; without --serve the file
// behaves exactly like the kit entrypoint and writes the dossier instead.
//
//   --serve           serve game/ instead of writing the dossier
//   --port <n>        preview port, a whole number from 1 to 65535 (default 8080)
//   --host <addr>     address to bind (default 127.0.0.1)
//   --out-dir <path>  dossier output directory (same as MAKEFUN_OUTPUT_DIR)
//   --help, -h        print this usage and exit
//
// The server answers /healthz with a small JSON status document, serves only
// files under game/, refuses paths that escape it, sends security headers, and
// logs one JSON line per request. It shuts down cleanly on SIGINT or SIGTERM.

function previewUsage(problem?: string): string {
  const lines = [
    'usage: node main.ts [--serve] [--port <1-65535>] [--host <address>] [--out-dir <path>]',
    '  --serve        serve game/ on localhost instead of writing the dossier',
    '  --port <n>     preview port (default 8080)',
    '  --host <addr>  bind address (default 127.0.0.1)',
    '  --out-dir <p>  dossier output directory (same as MAKEFUN_OUTPUT_DIR)',
    '  --help, -h     print this usage and exit',
  ];
  if (problem !== undefined) lines.unshift(`main.ts: ${problem}`);
  return lines.join('\n');
}

function parsePreviewArgs(argv: string[]): { serve: boolean; port: number; host: string; outDir: string | undefined } {
  const options = { serve: false, port: 8080, host: '127.0.0.1', outDir: undefined as string | undefined };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--serve') {
      options.serve = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      console.log(previewUsage());
      process.exit(0);
    }
    if (arg !== '--port' && arg !== '--host' && arg !== '--out-dir') {
      throw new Error(previewUsage(`unknown argument ${JSON.stringify(arg)}`));
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('-')) {
      throw new Error(previewUsage(`${arg} needs a value`));
    }
    i += 1;
    if (arg === '--port') {
      const port = Number(value);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(previewUsage(`--port must be a whole number from 1 to 65535, got ${JSON.stringify(value)}`));
      }
      options.port = port;
    } else if (arg === '--host') {
      options.host = value;
    } else {
      options.outDir = value;
    }
  }
  return options;
}

function previewContentType(file: string): string {
  switch (extname(file).toLowerCase()) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'text/javascript; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.json':
      return 'application/json; charset=utf-8';
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.gif':
      return 'image/gif';
    case '.webp':
      return 'image/webp';
    case '.svg':
      return 'image/svg+xml';
    case '.ico':
      return 'image/x-icon';
    case '.woff2':
      return 'font/woff2';
    case '.wav':
      return 'audio/wav';
    case '.mp3':
      return 'audio/mpeg';
    case '.ogg':
      return 'audio/ogg';
    case '.wasm':
      return 'application/wasm';
    case '.txt':
      return 'text/plain; charset=utf-8';
    default:
      return 'application/octet-stream';
  }
}

function logPreviewRequest(method: string, path: string, status: number, ms: number, bytes: number): void {
  console.log(JSON.stringify({
    time: new Date().toISOString(),
    service: 'sunset-strikers-preview',
    method,
    path,
    status,
    ms: Math.round(ms * 10) / 10,
    bytes,
  }));
}

async function runPreviewServer(gameRoot: string, port: number, host: string): Promise<void> {
  const startedAt = Date.now();
  const server = createServer((request, response) => {
    const begun = performance.now();
    const method = request.method ?? 'GET';
    const rawUrl = request.url ?? '/';
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(rawUrl, 'http://preview').pathname);
    } catch {
      response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('bad request');
      logPreviewRequest(method, rawUrl, 400, performance.now() - begun, 0);
      return;
    }
    if (pathname === '/healthz') {
      const body = JSON.stringify({
        status: 'ok',
        game: 'sunset-strikers',
        competition: 'best-soccer-game-20261207-1600',
        uptime_seconds: Math.floor((Date.now() - startedAt) / 1000),
      });
      const headers: Record<string, string> = {
        'content-type': 'application/json; charset=utf-8',
        'content-length': String(Buffer.byteLength(body)),
        'cache-control': 'no-store',
      };
      response.writeHead(200, headers);
      response.end(method === 'HEAD' ? undefined : body);
      logPreviewRequest(method, pathname, 200, performance.now() - begun, Buffer.byteLength(body));
      return;
    }
    if (method !== 'GET' && method !== 'HEAD') {
      response.writeHead(405, { 'content-type': 'text/plain; charset=utf-8', allow: 'GET, HEAD' }).end('method not allowed');
      logPreviewRequest(method, pathname, 405, performance.now() - begun, 0);
      return;
    }
    const target = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
    const candidate = resolve(gameRoot, target.slice(1));
    if (candidate !== gameRoot && !candidate.startsWith(gameRoot + sep)) {
      response.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('forbidden');
      logPreviewRequest(method, pathname, 403, performance.now() - begun, 0);
      return;
    }
    let body: Buffer;
    try {
      if (!statSync(candidate).isFile()) throw new Error('not a file');
      body = readFileSync(candidate);
    } catch {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found');
      logPreviewRequest(method, pathname, 404, performance.now() - begun, 0);
      return;
    }
    response.writeHead(200, {
      'content-type': previewContentType(candidate),
      'content-length': String(body.length),
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
      'referrer-policy': 'no-referrer',
      'cache-control': pathname.endsWith('.html') ? 'no-store' : 'public, max-age=3600',
    });
    response.end(method === 'HEAD' ? undefined : body);
    logPreviewRequest(method, pathname, 200, performance.now() - begun, body.length);
  });

  await new Promise<void>((resolveListening, rejectListening) => {
    server.once('error', rejectListening);
    server.listen(port, host, () => {
      server.removeListener('error', rejectListening);
      console.log(`Sunset Strikers preview on http://${host}:${port} (health: /healthz)`);
      resolveListening();
    });
  });

  await new Promise<void>((resolveShutdown) => {
    const shutdown = (signal: string): void => {
      console.log(`preview server stopping (${signal})`);
      server.close(() => resolveShutdown());
      setTimeout(() => resolveShutdown(), 5000).unref();
    };
    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));
  });
}

// Parse this run's flags before the kit's build below reads them: --out-dir
// redirects the dossier, --serve replaces the build with the preview server.
let preview: { serve: boolean; port: number; host: string; outDir: string | undefined };
try {
  preview = parsePreviewArgs(process.argv.slice(2));
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
if (preview.outDir !== undefined) process.env.MAKEFUN_OUTPUT_DIR = preview.outDir;
if (preview.serve) {
  const gameRoot = resolve(fileURLToPath(new URL('./game', import.meta.url)));
  await runPreviewServer(gameRoot, preview.port, preview.host);
  process.exit(0);
}

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  // buildDossier stops at its first refusal; print every one, each path with the cap it is over, and exit 1. The
  // grader keeps a run's output from you, so a local run (above) is where you read this before you submit.
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

/**
 * Every refusal buildDossier would make of `dir` under `caps`, one line each, where buildDossier itself stops at the
 * first: a cap (`dossier cap:`) with the path over it and what was measured, a count or bytes, or another rule a file
 * breaks (`dossier:`). `root` is the directory the kit hands in, game or app. It reads only directory listings and
 * each screenshot's first 8 bytes.
 */
function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // The tree, walked as buildDossier walks it: every file, directory and link is an entry, and the files' sizes are summed.
  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeDir)) found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    // The entries in each directory at the tree's root, at any depth: where a count over the cap comes from.
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} is a path of ${n(pathBytes)} bytes (max ${n(maxPathBytes)})`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    found.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) found.push(`dossier cap: ... and ${n(longPaths.length - 5)} more paths under ${root}/ over ${n(maxPathBytes)} bytes`);
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${root}/${top}/ (${n(count)})`);
      found.push(`dossier cap: ${root}/ has ${n(entries)} files and directories (max ${n(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${root}/${f.path} (${n(f.bytes)} bytes)`);
      found.push(`dossier cap: ${root}/'s files come to ${n(total)} bytes (max ${n(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html is a directory, not the page`);
    else if (index === undefined) found.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: ${root}/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  // screenshots/: its plain files whose names do not start with '.', in name order, as buildDossier reads them.
  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

/** What main.ts prints on stderr when buildDossier refuses: every refusal dossierRefusals finds, then buildDossier's own words. */
function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, root, caps);
  } catch {
    // A file that went away mid-walk: buildDossier's own words below still name what it refused.
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
