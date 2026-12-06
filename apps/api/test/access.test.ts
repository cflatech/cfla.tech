import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createAccessTokenVerifier } from '../src/access.ts';
import { createPrivateApp } from '../src/private.ts';
import { createPublicApp } from '../src/public.ts';
import { createSqliteTodoStore, openTodoDatabase } from '../src/todo-store.ts';

const issuer = 'https://test.cloudflareaccess.com';
const audience = 'test-app';
const { privateKey, publicKey } = await generateKeyPair('RS256');
const { privateKey: otherPrivateKey } = await generateKeyPair('RS256');
const keys = createLocalJWKSet({ keys: [await exportJWK(publicKey)] });
const database = new DatabaseSync(':memory:');
const verifyAccessToken = createAccessTokenVerifier(issuer, audience, keys);
const privateApp = createPrivateApp(verifyAccessToken, createSqliteTodoStore(database));
const statusPath = '/api/v1/status';
const sitePath = '/api/v1/public/site';
const todosPath = '/api/v1/todos';

after(() => database.close());

function sign({
  expiration = '5m',
  audienceClaim = audience,
  issuerClaim = issuer,
  notBefore = '0s',
  subject = 'test-user',
  type = 'app',
  key = privateKey,
} = {}) {
  return new SignJWT({ type })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(issuerClaim)
    .setAudience(audienceClaim)
    .setSubject(subject)
    .setExpirationTime(expiration)
    .setNotBefore(notBefore)
    .sign(key);
}

function getStatus(assertion?: string) {
  return privateApp.request(statusPath, {
    headers: assertion ? { 'Cf-Access-Jwt-Assertion': assertion } : {},
  });
}

test('public app serves public site data and has no private status route', async () => {
  const publicApp = createPublicApp();
  const response = await publicApp.request(sitePath);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { state: 'rebuilding' });
  assert.equal((await publicApp.request(statusPath)).status, 404);
  assert.equal((await publicApp.request(todosPath)).status, 404);
});

test('private status accepts a signed Access user assertion and prevents caching', async () => {
  const response = await getStatus(await sign());

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  const { checkedAt } = await response.json();
  assert.equal(new Date(checkedAt).toISOString(), checkedAt);
});

test('private status rejects missing and invalid Access assertions', async (t) => {
  const cases = [
    ['missing assertion', undefined],
    ['wrong signature', await sign({ key: otherPrivateKey })],
    ['wrong audience', await sign({ audienceClaim: 'another-app' })],
    ['wrong issuer', await sign({ issuerClaim: 'https://another.cloudflareaccess.com' })],
    ['expired assertion', await sign({ expiration: '-5m' })],
    ['future assertion', await sign({ notBefore: '5m' })],
    ['service token', await sign({ subject: '' })],
    ['global session token', await sign({ type: 'org' })],
  ] as const;

  for (const [name, assertion] of cases) {
    await t.test(name, async () => {
      const response = await getStatus(assertion);
      assert.equal(response.status, 401);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.deepEqual(await response.json(), { code: 'UNAUTHENTICATED' });
    });
  }
});

test('private health check only reports liveness and accepts requests without a user assertion', async () => {
  const response = await privateApp.request('/healthz');

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('todos persist across database reopen and are scoped to the verified Access user', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'cfla-todos-'));
  const path = join(directory, 'todos.sqlite');
  let file = openTodoDatabase(path);
  let app = createPrivateApp(verifyAccessToken, createSqliteTodoStore(file));
  const owner = await sign({ subject: 'todo-owner' });
  const other = await sign({ subject: 'todo-other' });
  const id = '60e57499-5179-4718-acdf-15f414d4b361';
  const todoPath = `${todosPath}/${id}`;

  function request(path: string, assertion?: string, method = 'GET', body?: object) {
    const headers = new Headers();
    if (assertion) headers.set('Cf-Access-Jwt-Assertion', assertion);
    if (body) headers.set('Content-Type', 'application/json');
    return app.request(path, { method, headers, body: body && JSON.stringify(body) });
  }

  try {
    assert.equal((await request(todosPath)).status, 401);
    assert.equal((await request(todosPath, other, 'POST', { id, text: ' ', owner: 'todo-owner' })).status, 400);
    assert.equal((await request(todosPath, owner, 'POST', { id, text: '\0invalid' })).status, 400);
    const malformed = await app.request(todosPath, {
      method: 'POST', headers: { 'Cf-Access-Jwt-Assertion': owner, 'Content-Type': 'application/json' }, body: '{',
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { code: 'INVALID_TODO' });
    const created = await request(todosPath, owner, 'POST', { id, text: '  本を読む  ' });
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), { id, text: '本を読む', completed: false });

    assert.deepEqual(await (await request(todosPath, other)).json(), { todos: [] });
    assert.equal((await request(todoPath, other, 'PATCH', { completed: true })).status, 404);
    assert.equal((await request(todoPath, other, 'DELETE')).status, 204);
    assert.equal((await request(todoPath, owner, 'PATCH', {})).status, 400);
    assert.equal((await request(todoPath, owner, 'PATCH', { text: '本を返す' })).status, 200);
    assert.equal((await request(todoPath, owner, 'PATCH', { completed: true })).status, 200);
    const retry = await request(todosPath, owner, 'POST', { id, text: '本を読む' });
    assert.equal(retry.status, 201);
    assert.deepEqual(await retry.json(), { id, text: '本を返す', completed: true });

    file.close();
    file = openTodoDatabase(path);
    app = createPrivateApp(verifyAccessToken, createSqliteTodoStore(file));
    const list = await request(todosPath, owner);
    assert.equal(list.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await list.json(), { todos: [{ id, text: '本を返す', completed: true }] });

    assert.equal((await request(todoPath, owner, 'PATCH', { completed: false })).status, 200);
    assert.deepEqual(await (await request(todosPath, owner)).json(), { todos: [{ id, text: '本を返す', completed: false }] });
    assert.equal((await request(todoPath, owner, 'DELETE')).status, 204);
    assert.deepEqual(await (await request(todosPath, owner)).json(), { todos: [] });
  } finally {
    file.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
