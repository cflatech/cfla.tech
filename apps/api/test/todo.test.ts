import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { createPrivateApp } from '../src/private.ts';
import type { StoredTodo } from '../src/todo-repository.ts';
import { SqliteTodoRepository } from '../src/todo-sqlite.ts';

const path = '/api/v1/todos';
const first = '11111111111111111111111111111111';
const second = '22222222222222222222222222222222';
const third = '33333333333333333333333333333333';

function useApi(repository: SqliteTodoRepository, clock: () => Date) {
  const app = createPrivateApp(async (assertion) => assertion === 'test-session' ? 'test-owner' : null, repository, clock);
  return async (method: string, body?: object, query = '') => {
    const response = await app.request(path + query, {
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
    assert.deepEqual(empty.body.backlog.items, []);
    assert.equal(empty.body.today, '2026-12-09');
    assert.equal(empty.body.rolloverInMs, 300_000);
    assert.equal((await request('POST', { id: first, title: '   ' })).status, 400);

    const created = await request('POST', { id: first, title: '  最初のタスク  ' });
    assert.equal(created.status, 200);
    assert.deepEqual(created.body.backlog.items[0], {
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
    const ids = (group: 'backlog' | 'selected') => list[group].items.map((todo: { id: string }) => todo.id);
    assert.deepEqual(ids('backlog'), [third, second, first]);
    assert.deepEqual((await request('POST', { id: second, title: '次のタスク' })).body, list);
    await update(second, { action: 'reorder', day: list.today, direction: 'up' });
    assert.deepEqual(ids('backlog'), [second, third, first]);
    await update(first, { action: 'selectDay', day: list.today, selected: true });
    await update(second, { action: 'selectDay', day: list.today, selected: true });
    await update(second, { action: 'reorder', day: list.today, direction: 'up' });
    assert.deepEqual(ids('selected'), [second, first]);
    await update(second, { action: 'selectDay', day: list.today, selected: false });
    assert.equal(list.backlog.items[1].todayOn, null);
    await update(second, { action: 'selectDay', day: list.today, selected: true });

    await update(first, { action: 'complete', checked: true });
    assert.equal(list.selected.items[0].completedAt, now.toISOString());
    const beforeEdit = list;
    const editFields = { action: 'edit', accountScope: list.accountScope };
    await update(first, { ...editFields, title: '  変更したタスク  ' });
    assert.deepEqual(list.selected.items, [
      { ...beforeEdit.selected.items[0], title: '変更したタスク' },
      ...beforeEdit.selected.items.slice(1),
    ]);
    assert.equal(list.revision, beforeEdit.revision + 1);

    const staleEdit = await request('PATCH', {
      id: first, ...editFields, title: '古い編集', revision: beforeEdit.revision,
    });
    assert.equal(staleEdit.status, 409);
    assert.deepEqual(staleEdit.body, { ...list, code: 'TODO_CONFLICT' });
    const afterEdit = list;
    await update(first, { ...editFields, title: '変更したタスク' });
    assert.deepEqual(list, afterEdit);

    await update(first, { ...editFields, title: 'さらに変更したタスク' });
    assert.deepEqual(await request('POST', { id: first, title: '最初のタスク' }), { status: 200, body: list });
    for (const title of ['変更したタスク', 'さらに変更したタスク']) {
      assert.equal((await request('POST', { id: first, title })).status, 409);
    }

    await update(first, { action: 'complete', checked: false });
    assert.equal(list.selected.items[0].completedAt, null);
    now = new Date('2026-12-09T14:59:00.000Z');
    await update(first, { action: 'complete', checked: true });
    await update(first, { action: 'archive' });
    await update(third, { action: 'archive' });
    assert.equal(list.archive.items[1].archivedAt, now.toISOString());
    assert.equal(list.archive.items[1].completedAt, now.toISOString());
    assert.equal(list.archive.items[0].archivedAt, now.toISOString());
    assert.equal(list.archive.items[0].completedAt, null);
    const archivedEdit = await request('PATCH', {
      id: first, ...editFields, title: 'アーカイブの編集', revision: list.revision,
    });
    assert.equal(archivedEdit.status, 404);
    assert.deepEqual(archivedEdit.body, { ...list, code: 'TODO_NOT_FOUND' });

    const savedArchive = list.archive;
    repository.close();
    repository = new SqliteTodoRepository(join(directory, 'todo.sqlite'));
    now = new Date('2026-12-09T15:00:00.000Z');
    request = useApi(repository, () => now);
    const reopened = await request('GET');
    assert.equal(reopened.status, 200);
    assert.deepEqual(reopened.body.archive, savedArchive);
    assert.equal(reopened.body.revision, list.revision);
    assert.equal(reopened.body.today, '2026-12-10');
    assert.equal(reopened.body.rolloverInMs, 86_400_000);
    assert.equal(reopened.body.backlog.items[0].todayOn, '2026-12-09');
    assert.deepEqual(await request('POST', { id: first, title: '最初のタスク' }), reopened);

    const staleDay = await request('PATCH', { id: second, action: 'reorder', direction: 'up', day: list.today, revision: list.revision });
    assert.equal(staleDay.status, 409);
    assert.equal(staleDay.body.today, reopened.body.today);
    assert.deepEqual(staleDay.body.archive, savedArchive);
  } finally {
    repository.close();
    await rm(directory, { recursive: true });
  }
});

test('opens an existing version 2 database without losing TODOs', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'cfla-todo-v2-'));
  const file = join(directory, 'todo.sqlite');
  t.after(() => rm(directory, { recursive: true }));
  const clock = () => new Date('2026-12-09T00:00:00.000Z');

  const original = new SqliteTodoRepository(file);
  let created;
  try {
    created = await useApi(original, clock)('POST', { id: first, title: '保存済みのタスク' });
    assert.equal(created.status, 200);
  } finally {
    original.close();
  }

  const db = new DatabaseSync(file);
  try {
    db.exec('DROP TABLE todo_creation_titles; DROP INDEX todos_by_position; PRAGMA user_version = 2;');
  } finally {
    db.close();
  }

  const reopened = new SqliteTodoRepository(file);
  try {
    const request = useApi(reopened, clock);
    assert.deepEqual(await request('GET'), created);
    const edited = await request('PATCH', {
      id: first, action: 'edit', title: '改名後のタスク', accountScope: created.body.accountScope,
      revision: created.body.revision,
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.backlog.items[0].title, '改名後のタスク');
    assert.deepEqual(await request('POST', { id: first, title: '保存済みのタスク' }), edited);
  } finally {
    reopened.close();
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
    otherRequest('PATCH', { id: first, ...fields }),
  ]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  const accepted = results.find(({ status }) => status === 200)?.body;
  const rejected = results.find(({ status }) => status === 409)?.body;
  assert.equal(accepted.revision, current.revision + 1);
  assert.equal(rejected.code, 'TODO_CONFLICT');
  assert.deepEqual(rejected.backlog, accepted.backlog);
  assert.deepEqual((await request('GET')).body, accepted);
});

test('a drag moves across rows in one revision and preserves the other list', async (t) => {
  const repository = new SqliteTodoRepository(':memory:');
  t.after(() => repository.close());
  const now = new Date('2026-12-09T00:00:00.000Z');
  const today = '2026-12-09';
  const request = useApi(repository, () => now);
  const items = Array.from({ length: 7 }, (_, index): StoredTodo => ({
    position: index + 1,
    todo: {
      id: String(index + 1).repeat(32), title: `Task ${index + 1}`,
      createdAt: now.toISOString(), completedAt: null, archivedAt: null,
      todayOn: index % 2 === 0 ? null : today,
    },
  }));
  assert.equal(await repository.write('test-owner', 0, items), true);

  const { body: current } = await request('GET');
  const move = {
    action: 'move', id: items[0].todo.id, anchorId: items[6].todo.id, placement: 'after',
    accountScope: current.accountScope, day: today, revision: current.revision,
  };
  const down = await request('PATCH', move);
  assert.equal(down.status, 200);
  assert.equal(down.body.revision, current.revision + 1);
  assert.deepEqual(down.body.backlog.items, [3, 5, 7, 1].map((position) => items[position - 1].todo));
  assert.deepEqual(down.body.selected, current.selected);
  assert.equal((await request('PATCH', move)).status, 409);

  const up = await request('PATCH', {
    ...move, revision: down.body.revision, anchorId: items[2].todo.id, placement: 'before',
  });
  assert.equal(up.status, 200);
  assert.equal(up.body.revision, down.body.revision + 1);
  assert.deepEqual(up.body.backlog, current.backlog);

  const revision = up.body.revision;
  const noop = await request('PATCH', { ...move, revision, anchorId: items[2].todo.id, placement: 'before' });
  assert.deepEqual(noop, { status: 200, body: up.body });
  const otherList = await request('PATCH', { ...move, revision, anchorId: items[1].todo.id });
  assert.deepEqual(otherList, { status: 409, body: { ...up.body, code: 'TODO_CONFLICT' } });
});

test('TODO titles reject NUL and titles over 256 code units before saving', async (t) => {
  const repository = new SqliteTodoRepository(':memory:');
  t.after(() => repository.close());
  const request = useApi(repository, () => new Date('2026-12-09T00:00:00.000Z'));

  for (const title of ['A\0B', 'a'.repeat(257)]) {
    assert.equal((await request('POST', { id: first, title })).status, 400);
  }
  assert.equal((await request('GET')).body.revision, 0);

  const title = 'あ'.repeat(256);
  const created = await request('POST', { id: first, title });
  assert.equal(created.status, 200);
  assert.equal(created.body.backlog.items[0].title, title);
  assert.deepEqual(await request('POST', { id: first, title }), created);

  for (const invalidTitle of ['   ', 'A\0B', 'a'.repeat(257)]) {
    const result = await request('PATCH', {
      id: first, action: 'edit', title: invalidTitle, revision: created.body.revision,
      accountScope: created.body.accountScope,
    });
    assert.equal(result.status, 400);
  }
  assert.deepEqual(await request('GET'), created);
});

test('TODO reads, updates, and conflicts return bounded pages in stable order', async (t) => {
  const repository = new SqliteTodoRepository(':memory:');
  t.after(() => repository.close());
  const now = new Date('2026-12-09T00:00:00.000Z');
  const today = '2026-12-09';
  const request = useApi(repository, () => now);
  const legacyTitle = '長'.repeat(1500);
  const idAt = (position: number) => position.toString(16).padStart(32, '0');
  const items: StoredTodo[] = Array.from({ length: 203 }, (_, index) => {
    const position = index + 1;
    return {
      position,
      todo: {
        id: idAt(position),
        title: position === 103 ? legacyTitle : `Task ${position}`,
        createdAt: now.toISOString(),
        completedAt: null,
        archivedAt: position > 102 ? now.toISOString() : null,
        todayOn: position > 51 && position <= 102 ? today : null,
      },
    };
  });
  assert.equal(await repository.write('test-owner', 0, items), true);

  const firstPages = (await request('GET')).body;
  assert.equal(firstPages.backlog.items.length, 50);
  assert.equal(firstPages.selected.items.length, 50);
  assert.equal(firstPages.archive.items.length, 50);
  assert.equal(firstPages.archive.total, 101);
  assert.equal(firstPages.archive.items[0].id, idAt(203));
  assert.equal(firstPages.archive.items[49].id, idAt(154));
  assert.equal((await request('GET', undefined, '?archive=0')).status, 400);

  const laterPages = (await request('GET', undefined, '?backlog=2&selected=2&archive=2')).body;
  assert.deepEqual(laterPages.backlog.items, [items[50].todo]);
  assert.deepEqual(laterPages.selected.items, [items[101].todo]);
  assert.equal(laterPages.archive.items[0].id, idAt(153));
  assert.equal(laterPages.archive.items[49].id, idAt(104));

  const older = (await request('GET', undefined, '?archive=99')).body.archive;
  assert.equal(older.page, 3);
  assert.equal(older.items.length, 1);
  assert.equal(older.items[0].title, `${legacyTitle.slice(0, 1023)}…`);
  const snapshot = await repository.read('test-owner', idAt(103));
  assert.equal(snapshot.items.find(({ todo }) => todo.id === idAt(103))?.todo.title, legacyTitle);

  const reorder = { id: idAt(51), action: 'reorder', direction: 'up', day: today, revision: laterPages.revision };
  const updated = await request('PATCH', reorder, '?backlog=2&archive=2');
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body.backlog.items, [items[49].todo]);
  assert.equal(updated.body.archive.items.length, 50);
  const conflict = await request('PATCH', reorder, '?backlog=2&archive=2');
  assert.equal(conflict.status, 409);
  assert.deepEqual(conflict.body.archive, updated.body.archive);

  const retryArchived = await request('POST', { id: idAt(104), title: items[103].todo.title });
  assert.equal(retryArchived.status, 200);
  assert.equal(retryArchived.body.revision, updated.body.revision);

  const added = await request('POST', { id: idAt(204), title: 'New task' }, '?backlog=1&selected=2&archive=2');
  assert.equal(added.status, 200);
  assert.equal(added.body.backlog.page, 1);
  assert.equal(added.body.backlog.items[0].id, idAt(204));
  assert.deepEqual(added.body.backlog.items.slice(1), items.slice(0, 49).map(({ todo }) => todo));
  assert.deepEqual(added.body.selected, laterPages.selected);
  assert.deepEqual(added.body.archive, laterPages.archive);
});
