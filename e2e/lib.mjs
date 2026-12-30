// Shared by the browser checks: starts the site and opens the installed Edge without a window, sound off.
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const out = join(root, '.out');

/** The browser keeps its files (and later the speech model) here, on the roomy drive. */
const PROFILE = process.env.CHIRPCLIP_E2E_PROFILE ?? 'D:/tmp-edge-chirpclip';
/** Which installed browser: msedge (default) or chrome. Give Chrome its own profile folder. */
const CHANNEL = process.env.CHIRPCLIP_E2E_BROWSER ?? 'msedge';

export async function startSite() {
  const server = await createServer({ root: join(root, 'site'), logLevel: 'error', server: { port: 5183, host: '127.0.0.1' } });
  await server.listen();
  const url = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:5183/';
  return { url, close: () => server.close() };
}

export async function openBrowser(options = {}) {
  mkdirSync(PROFILE, { recursive: true });
  const context = await chromium.launchPersistentContext(PROFILE, {
    channel: CHANNEL,
    headless: true,
    args: ['--mute-audio', '--disable-features=msEdgeSidebarV2', ...(options.args ?? [])],
    viewport: options.viewport ?? { width: 1280, height: 860 },
    acceptDownloads: true,
    downloadsPath: join(out, 'downloads'),
  });
  const page = context.pages()[0] ?? (await context.newPage());
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return { context, page, errors, close: () => context.close() };
}
