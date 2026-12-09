import { createRoute, type OpenAPIHono, z } from '@hono/zod-openapi';
import type { PrivateEnv } from './private.ts';
import type { StoredTodo, TodoRepository, TodoSnapshot } from './todo-repository.ts';

const todoId = z.string().regex(/^[a-f0-9]{32}$/);
const todoSchema = z.object({
  id: todoId,
  title: z.string(),
  createdAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
  archivedAt: z.iso.datetime().nullable(),
  todayOn: z.iso.date().nullable(),
}).openapi('Todo');

const listSchema = z.object({
  todos: z.array(todoSchema),
  revision: z.number().int().nonnegative(),
  today: z.iso.date(),
  rolloverInMs: z.number().int().positive(),
});

const createSchema = z.strictObject({
  id: todoId,
  title: z.string().trim().min(1),
}).openapi('CreateTodo');

const updateFields = {
  id: todoId,
  revision: z.number().int().nonnegative(),
};
const updateSchema = z.discriminatedUnion('action', [
  z.strictObject({ ...updateFields, action: z.literal('complete'), checked: z.boolean() }),
  z.strictObject({ ...updateFields, action: z.literal('selectDay'), day: z.iso.date(), selected: z.boolean() }),
  z.strictObject({ ...updateFields, action: z.literal('archive') }),
  z.strictObject({ ...updateFields, action: z.literal('reorder'), day: z.iso.date(), direction: z.enum(['up', 'down']) }),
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
  responses: { 200: listResponse, 401: unauthorized },
});
const createTodoRoute = createRoute({
  method: 'post', path: todoPath, security, operationId: 'createTodo',
  request: { body: { required: true, content: { 'application/json': { schema: createSchema } } } },
  responses: { 200: listResponse, 400: invalid, 401: unauthorized, 409: conflict },
});
const updateTodoRoute = createRoute({
  method: 'patch', path: todoPath, security, operationId: 'updateTodo',
  request: { body: { required: true, content: { 'application/json': { schema: updateSchema } } } },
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

function listForResponse(snapshot: TodoSnapshot, now: Date): z.infer<typeof listSchema> {
  const today = tokyoDate.format(now);
  return {
    todos: snapshot.items.map(({ todo }) => todo),
    revision: snapshot.revision,
    today,
    // 15:00 UTC is the next midnight in Tokyo.
    rolloverInMs: Date.parse(`${today}T15:00:00.000Z`) - now.getTime(),
  };
}

function nextPosition(items: StoredTodo[]) {
  return (items.at(-1)?.position ?? 0) + 1;
}

function updatedItems(
  items: StoredTodo[], item: StoredTodo, update: z.infer<typeof updateSchema>, now: Date, today: string,
): StoredTodo[] {
  switch (update.action) {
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
    case 'reorder': {
      const inToday = item.todo.todayOn === today;
      const list = items.filter(({ todo }) => !todo.archivedAt && (todo.todayOn === today) === inToday);
      const index = list.indexOf(item);
      const neighbor = list[index + (update.direction === 'up' ? -1 : 1)];
      if (!neighbor) return [];
      return [{ ...item, position: neighbor.position }, { ...neighbor, position: item.position }];
    }
  }
}

export function registerTodoRoutes(app: OpenAPIHono<PrivateEnv>, repository: TodoRepository, clock: () => Date) {
  const currentList = async (owner: string) => listForResponse(await repository.read(owner), clock());
  const conflictFor = (list: z.infer<typeof listSchema>) => ({ ...list, code: 'TODO_CONFLICT' as const });

  app.openapi(listRoute, async (c) => c.json(await currentList(c.get('todoOwner')), 200));

  app.openapi(createTodoRoute, async (c) => {
    const owner = c.get('todoOwner');
    const { id, title } = c.req.valid('json');
    const snapshot = await repository.read(owner);
    const existing = snapshot.items.find(({ todo }) => todo.id === id);
    if (existing) {
      const list = listForResponse(snapshot, clock());
      return existing.todo.title === title ? c.json(list, 200) : c.json(conflictFor(list), 409);
    }

    const saved = await repository.write(owner, snapshot.revision, [{
      position: nextPosition(snapshot.items),
      todo: { id, title, createdAt: clock().toISOString(), completedAt: null, archivedAt: null, todayOn: null },
    }]);
    const list = await currentList(owner);
    if (saved || list.todos.some((todo) => todo.id === id && todo.title === title)) return c.json(list, 200);
    return c.json(conflictFor(list), 409);
  });

  app.openapi(updateTodoRoute, async (c) => {
    const owner = c.get('todoOwner');
    const update = c.req.valid('json');
    const snapshot = await repository.read(owner);
    const item = snapshot.items.find(({ todo }) => todo.id === update.id);
    const now = clock();
    const list = listForResponse(snapshot, now);
    if (!item || (item.todo.archivedAt && update.action !== 'archive')) {
      return c.json({ ...list, code: 'TODO_NOT_FOUND' }, 404);
    }
    if (item.todo.archivedAt) return c.json(list, 200);
    if (update.revision !== snapshot.revision || ('day' in update && update.day !== list.today)) {
      return c.json(conflictFor(list), 409);
    }

    const changes = updatedItems(snapshot.items, item, update, now, list.today);
    if (changes.length === 0) return c.json(list, 200);

    const saved = await repository.write(owner, snapshot.revision, changes);
    const updated = await currentList(owner);
    return saved ? c.json(updated, 200) : c.json(conflictFor(updated), 409);
  });
}
