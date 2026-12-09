import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createPrivateApp } from '../src/private.ts';
import { SqliteTodoRepository } from '../src/todo-sqlite.ts';

const path = '/api/v1/todos';
const first = '11111111111111111111111111111111';
const second = '22222222222222222222222222222222';
const third = '33333333333333333333333333333333';

function useApi(repository: SqliteTodoRepository, clock: () => Date) {
  const app = createPrivateApp(async (assertion) => assertion === 'test-session' ? 'test-owner' : null, repository, clock);
  return async (method: string, body?: object) => {
    const response = await app.request(path, {
      method,
      headers: { 'Cf-Access-Jwt-Assertion': 'test-session', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
}

test('TODO lifecycle survives closing and reopening the SQLite database', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cfla-todo-test-'));
  let repository = new SqliteTodoRepository(join(directory, 'todo.sqlite'));
  let now = new Date('2026-12-09T14:55:00.000Z');
  try {
    let request = useApi(repository, () => now);
    const empty = await request('GET');
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.body.todos, []);
    assert.equal(empty.body.today, '2026-12-09');
    assert.equal(empty.body.rolloverInMs, 300_000);
    assert.equal((await request('POST', { id: first, title: '   ' })).status, 400);

    const created = await request('POST', { id: first, title: '  最初のタスク  ' });
    assert.equal(created.status, 200);
    assert.deepEqual(created.body.todos[0], {
      id: first, title: '最初のタスク', createdAt: now.toISOString(), completedAt: null, archivedAt: null, todayOn: null,
    });
    assert.deepEqual((await request('POST', { id: first, title: '最初のタスク' })).body, created.body);
    assert.equal((await request('POST', { id: first, title: '重複するID' })).status, 409);
    assert.equal((await request('POST', { id: second, title: '次のタスク' })).status, 200);
    let list = (await request('POST', { id: third, title: 'アーカイブ対象' })).body;

    const update = async (id: string, fields: object) => {
      const result = await request('PATCH', { id, revision: list.revision, ...fields });
      assert.equal(result.status, 200);
      list = result.body;
    };
    const ids = () => list.todos.map((todo: { id: string }) => todo.id);
    await update(second, { action: 'reorder', day: list.today, direction: 'up' });
    assert.deepEqual(ids(), [second, first, third]);
    await update(first, { action: 'selectDay', day: list.today, selected: true });
    await update(second, { action: 'selectDay', day: list.today, selected: true });
    await update(second, { action: 'reorder', day: list.today, direction: 'up' });
    assert.deepEqual(ids(), [third, second, first]);
    await update(second, { action: 'selectDay', day: list.today, selected: false });
    assert.equal(list.todos[2].todayOn, null);
    await update(second, { action: 'selectDay', day: list.today, selected: true });

    await update(first, { action: 'complete', checked: true });
    assert.equal(list.todos[1].completedAt, now.toISOString());
    await update(first, { action: 'complete', checked: false });
    assert.equal(list.todos[1].completedAt, null);
    now = new Date('2026-12-09T14:59:00.000Z');
    await update(first, { action: 'complete', checked: true });
    await update(first, { action: 'archive' });
    await update(third, { action: 'archive' });
    assert.equal(list.todos[1].archivedAt, now.toISOString());
    assert.equal(list.todos[1].completedAt, now.toISOString());
    assert.equal(list.todos[0].archivedAt, now.toISOString());
    assert.equal(list.todos[0].completedAt, null);

    const saved = list.todos;
    repository.close();
    repository = new SqliteTodoRepository(join(directory, 'todo.sqlite'));
    now = new Date('2026-12-09T15:00:00.000Z');
    request = useApi(repository, () => now);
    const reopened = await request('GET');
    assert.equal(reopened.status, 200);
    assert.deepEqual(reopened.body.todos, saved);
    assert.equal(reopened.body.revision, list.revision);
    assert.equal(reopened.body.today, '2026-12-10');
    assert.equal(reopened.body.rolloverInMs, 86_400_000);
    assert.equal(reopened.body.todos[2].todayOn, '2026-12-09');

    const staleDay = await request('PATCH', { id: second, action: 'reorder', direction: 'up', day: list.today, revision: list.revision });
    assert.equal(staleDay.status, 409);
    assert.equal(staleDay.body.today, reopened.body.today);
    assert.deepEqual(staleDay.body.todos, saved);
  } finally {
    repository.close();
    await rm(directory, { recursive: true });
  }
});

test('only one concurrent reorder can use the same list revision', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'cfla-todo-concurrency-'));
  const file = join(directory, 'todo.sqlite');
  const repository = new SqliteTodoRepository(file);
  const otherConnection = new SqliteTodoRepository(file);
  t.after(async () => {
    repository.close();
    otherConnection.close();
    await rm(directory, { recursive: true });
  });

  const clock = () => new Date('2026-12-09T00:00:00.000Z');
  const request = useApi(repository, clock);
  const otherRequest = useApi(otherConnection, clock);
  await request('POST', { id: first, title: 'first' });
  await request('POST', { id: second, title: 'second' });
  const { body: current } = await request('POST', { id: third, title: 'third' });
  const fields = { action: 'reorder', direction: 'up', day: current.today, revision: current.revision };

  const results = await Promise.all([
    request('PATCH', { id: second, ...fields }),
    otherRequest('PATCH', { id: third, ...fields }),
  ]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  const accepted = results.find(({ status }) => status === 200)?.body;
  const rejected = results.find(({ status }) => status === 409)?.body;
  assert.equal(accepted.revision, current.revision + 1);
  assert.equal(rejected.code, 'TODO_CONFLICT');
  assert.deepEqual(rejected.todos, accepted.todos);
  assert.deepEqual((await request('GET')).body, accepted);
});
