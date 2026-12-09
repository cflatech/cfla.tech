import { existsSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { accessVerifierFromEnvironment } from './access.ts';
import { createDevAccess } from './dev-access.ts';
import { createPrivateApp } from './private.ts';
import { createPublicApp } from './public.ts';
import { openTodoRepository } from './todo-sqlite.ts';

const envFile = fileURLToPath(new URL('../../../.env.access', import.meta.url));

if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const verifyAccessToken = accessVerifierFromEnvironment();
const devAccess = await createDevAccess();
const hostname = '127.0.0.1';
const privatePort = 8788;
const privateApp = createPrivateApp(
  async (assertion) => await devAccess.verify(assertion) ?? await verifyAccessToken?.(assertion) ?? null,
  openTodoRepository(),
);

serve({ fetch: createPublicApp().fetch, hostname, port: 8787 });
serve({
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== '/__dev/access') return privateApp.fetch(request);

    // Only the local Vite server needs to fetch an assertion.
    if (request.method !== 'GET' || request.headers.get('host') !== `${hostname}:${privatePort}` ||
      request.headers.get('X-Cfla-Dev-Access') !== '1') {
      return new Response(null, { status: 404 });
    }
    return new Response(await devAccess.getAssertion(), { headers: { 'Cache-Control': 'no-store' } });
  },
  hostname,
  port: privatePort,
});
