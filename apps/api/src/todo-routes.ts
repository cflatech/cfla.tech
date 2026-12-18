import { createHash } from 'node:crypto';
import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { PrivateEnv } from './private.ts';
import type { StoredTodo, TodoChange, TodoPages, TodoRepository, TodoSnapshot } from './todo-repository.ts';

const todoId = z.string().regex(/^[a-f0-9]{32}$/);
const accountScope = z.string().regex(/^[a-f0-9]{64}$/);
const todoSchema = z.object({
  id: todoId,
  title: z.string(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  archivedAt: z.iso.datetime().nullable(),
  todayOn: z.iso.date().nullable(),
}).openapi('Todo');

const pageSchema = z.object({
  items: z.array(todoSchema),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
}).openapi('TodoPage');

const listSchema = z.object({
  accountScope,
  backlog: pageSchema,
  selected: pageSchema,
  archive: pageSchema,
  revision: z.number().int().nonnegative(),
  today: z.iso.date(),
  rolloverInMs: z.number().int().positive(),
});

const pageNumber = z.coerce.number().int().positive().optional();
const pageQuery = z.object({ backlog: pageNumber, selected: pageNumber, archive: pageNumber });

const todoTitle = z.string().trim().min(1).max(256)
  .refine((title) => !title.includes('\0'), 'A TODO title cannot contain NUL characters')
  .openapi({ pattern: '^[^\\u0000]*$' });
const createSchema = z.strictObject({ id: todoId, title: todoTitle }).openapi('CreateTodo');

const updateFields = {
  id: todoId,
  revision: z.number().int().nonnegative(),
};
const updateSchema = z.discriminatedUnion('action', [
  z.strictObject({ ...updateFields, action: z.literal('edit'), title: todoTitle, accountScope }),
  z.strictObject({ ...updateFields, action: z.literal('complete'), checked: z.boolean() }),
  z.strictObject({ ...updateFields, action: z.literal('selectDay'), day: z.iso.date(), selected: z.boolean() }),
  z.strictObject({ ...updateFields, action: z.literal('archive') }),
  z.strictObject({ ...updateFields, action: z.literal('reorder'), day: z.iso.date(), direction: z.enum(['up', 'down']) }),
  z.strictObject({
    ...updateFields, action: z.literal('move'), day: z.iso.date(), accountScope,
    anchorId: todoId, placement: z.enum(['before', 'after']),
  }),
]).openapi('UpdateTodo');

const todoPath = '/api/v1/todos';
const security = [{ cloudflareAccess: [] }];
const listResponse = {
  description: 'Ordered TODOs for the signed-in account',
  content: { 'application/json': { schema: listSchema.openapi('TodoList') } },
};
const unauthorized = {
  description: 'Missing or invalid Cloudflare Access assertion',
  content: { 'application/json': { schema: z.object({ code: z.literal('UNAUTHENTICATED') }).openapi('AuthenticationError') } },
};
const conflict = {
  description: 'The requested change conflicts with the current list',
  content: { 'application/json': { schema: listSchema.extend({ code: z.literal('TODO_CONFLICT') }).openapi('TodoConflict') } },
};
const invalid = { description: 'Invalid TODO request' };

const listRoute = createRoute({
  method: 'get', path: todoPath, security, operationId: 'listTodos',
  request: { query: pageQuery },
  responses: { 200: listResponse, 400: invalid, 401: unauthorized },
});
const createTodoRoute = createRoute({
  method: 'post', path: todoPath, security, operationId: 'createTodo',
  request: { query: pageQuery, body: { required: true, content: { 'application/json': { schema: createSchema } } } },
  responses: { 200: listResponse, 400: invalid, 401: unauthorized, 409: conflict },
});
const updateTodoRoute = createRoute({
  method: 'patch', path: todoPath, security, operationId: 'updateTodo',
  request: { query: pageQuery, body: { required: true, content: { 'application/json': { schema: updateSchema } } } },
  responses: {
    200: listResponse,
    400: invalid,
    401: unauthorized,
    404: {
      description: 'The TODO is missing or already archived',
      content: { 'application/json': { schema: listSchema.extend({ code: z.literal('TODO_NOT_FOUND') }) } },
    },
    409: conflict,
  },
});

const tokyoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
});

function scopeFor(owner: string): string {
  return createHash('sha256').update(owner).digest('hex');
}

function titleHash(id: string, title: string): string {
  return createHash('sha256').update(JSON.stringify([id, title])).digest('hex');
}

function matchesCreation(snapshot: TodoSnapshot, id: string, title: string): boolean {
  return snapshot.creationTitleHash === null
    ? snapshot.items.some(({ todo }) => todo.id === id && todo.title === title)
    : snapshot.creationTitleHash === titleHash(id, title);
}

function nextPosition(items: StoredTodo[]) {
  return (items.at(-1)?.position ?? 0) + 1;
}

function updatedItems(
  items: StoredTodo[], item: StoredTodo, update: z.infer<typeof updateSchema>, now: Date, today: string,
): TodoChange[] | null {
  switch (update.action) {
    case 'edit':
      return update.title === item.todo.title ? [] : [
        { ...item, todo: { ...item.todo, title: update.title }, previousTitleHash: titleHash(item.todo.id, item.todo.title) },
      ];
    case 'complete': {
      const completedAt = update.checked ? item.todo.completedAt ?? now.toISOString() : null;
      return completedAt === item.todo.completedAt ? [] : [{ ...item, todo: { ...item.todo, completedAt } }];
    }
    case 'selectDay': {
      const todayOn = update.selected ? today : null;
      return todayOn === item.todo.todayOn ? [] : [{ position: nextPosition(items), todo: { ...item.todo, todayOn } }];
    }
    case 'archive':
      return [{ ...item, todo: { ...item.todo, archivedAt: now.toISOString() } }];
    case 'reorder':
    case 'move': {
      const inToday = item.todo.todayOn === today;
      const list = items.filter(({ todo }) => !todo.archivedAt && (todo.todayOn === today) === inToday);
      const index = list.indexOf(item);
      let destination: number;
      if (update.action === 'reorder') {
        destination = index + (update.direction === 'up' ? -1 : 1);
      } else {
        const anchorIndex = list.findIndex(({ todo }) => todo.id === update.anchorId);
        if (anchorIndex === -1) return null;
        if (anchorIndex === index) return [];
        // Removing the dragged item shifts any anchor that followed it one place up.
        destination = anchorIndex + (update.placement === 'after' ? 1 : 0) - (index < anchorIndex ? 1 : 0);
      }
      if (!list[destination] || destination === index) return [];

      const start = Math.min(index, destination);
      const reordered = list.slice(start, Math.max(index, destination) + 1);
      reordered.splice(index - start, 1);
      reordered.splice(destination - start, 0, item);
      return reordered.map((entry, offset) => ({ ...entry, position: list[start + offset].position }));
    }
  }
}

export function registerTodoRoutes(app: OpenAPIHono<PrivateEnv>, repository: TodoRepository, clock: () => Date) {
  const currentList = async (owner: string, pages: TodoPages): Promise<z.infer<typeof listSchema>> => {
    const now = clock();
    const today = tokyoDate.format(now);
    return {
      ...await repository.readPages(owner, today, pages),
      accountScope: scopeFor(owner),
      today,
      // 15:00 UTC is the next midnight in Tokyo.
      rolloverInMs: Date.parse(`${today}T15:00:00.000Z`) - now.getTime(),
    };
  };
  const conflictFor = (list: z.infer<typeof listSchema>) => ({ ...list, code: 'TODO_CONFLICT' as const });

  app.openapi(listRoute, async (c) => c.json(await currentList(c.get('todoOwner'), c.req.valid('query')), 200));

  app.openapi(createTodoRoute, async (c) => {
    const owner = c.get('todoOwner');
    const pages = c.req.valid('query');
    const { id, title } = c.req.valid('json');
    const snapshot = await repository.read(owner, id);
    if (snapshot.items.some(({ todo }) => todo.id === id)) {
      const list = await currentList(owner, pages);
      return matchesCreation(snapshot, id, title) ? c.json(list, 200) : c.json(conflictFor(list), 409);
    }

    const first = snapshot.items[0];
    const saved = await repository.write(owner, snapshot.revision, [{
      position: first ? first.position - 1 : 1,
      todo: { id, title, createdAt: clock().toISOString(), completedAt: null, archivedAt: null, todayOn: null },
    }]);
    const confirmed = saved || matchesCreation(await repository.read(owner, id), id, title);
    const list = await currentList(owner, pages);
    if (confirmed) return c.json(list, 200);
    return c.json(conflictFor(list), 409);
  });

  app.openapi(updateTodoRoute, async (c) => {
    const owner = c.get('todoOwner');
    const pages = c.req.valid('query');
    const update = c.req.valid('json');
    if ('accountScope' in update && update.accountScope !== scopeFor(owner)) {
      return c.json(conflictFor(await currentList(owner, pages)), 409);
    }
    const snapshot = await repository.read(owner, update.id);
    const item = snapshot.items.find(({ todo }) => todo.id === update.id);
    if (!item || (item.todo.archivedAt && update.action !== 'archive')) {
      return c.json({ ...await currentList(owner, pages), code: 'TODO_NOT_FOUND' }, 404);
    }
    if (item.todo.archivedAt) return c.json(await currentList(owner, pages), 200);
    const now = clock();
    const today = tokyoDate.format(now);
    if (update.revision !== snapshot.revision || ('day' in update && update.day !== today)) {
      return c.json(conflictFor(await currentList(owner, pages)), 409);
    }

    const changes = updatedItems(snapshot.items, item, update, now, today);
    if (!changes) return c.json(conflictFor(await currentList(owner, pages)), 409);
    if (changes.length === 0) return c.json(await currentList(owner, pages), 200);

    const saved = await repository.write(owner, snapshot.revision, changes);
    const updated = await currentList(owner, pages);
    return saved ? c.json(updated, 200) : c.json(conflictFor(updated), 409);
  });
}
