import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import { HTTPException } from 'hono/http-exception';
import type { AccessTokenVerifier } from './access.ts';
import type { TodoStore } from './todo-store.ts';

const security = [{ cloudflareAccess: [] }];
const unauthenticated = {
  description: 'Missing or invalid Cloudflare Access assertion',
  content: {
    'application/json': {
      schema: z.object({ code: z.literal('UNAUTHENTICATED') }).openapi('AuthenticationError'),
    },
  },
};

const statusRoute = createRoute({
  method: 'get',
  path: '/api/v1/status',
  operationId: 'getPrivateStatus',
  security,
  responses: {
    200: {
      description: 'API status',
      content: {
        'application/json': {
          schema: z.object({ checkedAt: z.iso.datetime() }).openapi('PrivateStatus'),
        },
      },
    },
    401: unauthenticated,
  },
});

const todoId = z.uuid();
const todoText = z.string().trim().min(1).max(500).regex(/^[^\r\n\u2028\u2029]+$/u)
  .refine((text) => !text.includes('\0'));
const todoSchema = z.object({ id: todoId, text: todoText, completed: z.boolean() }).openapi('Todo');
const todoParams = z.object({ id: todoId });
const invalidTodo = {
  description: 'Invalid task input',
  content: { 'application/json': { schema: z.object({ code: z.literal('INVALID_TODO') }) } },
};
const todoResponse = {
  description: 'Task',
  content: { 'application/json': { schema: todoSchema } },
};

const listTodos = createRoute({
  method: 'get',
  path: '/api/v1/todos',
  operationId: 'listTodos',
  security,
  responses: {
    200: {
      description: 'Tasks belonging to the authenticated user',
      content: { 'application/json': { schema: z.object({ todos: z.array(todoSchema) }) } },
    },
    401: unauthenticated,
  },
});

const addTodo = createRoute({
  method: 'post',
  path: '/api/v1/todos',
  operationId: 'addTodo',
  security,
  request: {
    body: {
      required: true,
      content: { 'application/json': { schema: z.strictObject({ id: todoId, text: todoText }) } },
    },
  },
  responses: { 201: todoResponse, 400: invalidTodo, 401: unauthenticated },
});

const updateTodo = createRoute({
  method: 'patch',
  path: '/api/v1/todos/{id}',
  operationId: 'updateTodo',
  security,
  request: {
    params: todoParams,
    body: {
      required: true,
      content: {
        'application/json': {
          schema: z.strictObject({ text: todoText.optional(), completed: z.boolean().optional() })
            .refine(({ text, completed }) => text !== undefined || completed !== undefined)
            .openapi({ minProperties: 1 }),
        },
      },
    },
  },
  responses: {
    200: todoResponse,
    400: invalidTodo,
    401: unauthenticated,
    404: {
      description: 'Task not found',
      content: { 'application/json': { schema: z.object({ code: z.literal('TODO_NOT_FOUND') }) } },
    },
  },
});

const deleteTodo = createRoute({
  method: 'delete',
  path: '/api/v1/todos/{id}',
  operationId: 'deleteTodo',
  security,
  request: { params: todoParams },
  responses: { 204: { description: 'Task absent' }, 400: invalidTodo, 401: unauthenticated },
});

export function createPrivateApp(verifyAccessToken: AccessTokenVerifier, todos: TodoStore) {
  const app = new OpenAPIHono<{ Variables: { owner: string } }>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json({ code: 'INVALID_TODO' } as const, 400);
      }
    },
  });

  app.openAPIRegistry.registerComponent('securitySchemes', 'cloudflareAccess', {
    type: 'apiKey',
    in: 'header',
    name: 'Cf-Access-Jwt-Assertion',
  });

  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.onError((error, c) => {
    if (error instanceof HTTPException) {
      return error.status === 400 ? c.json({ code: 'INVALID_TODO' }, 400) : error.getResponse();
    }
    console.error(error);
    return c.text('Internal Server Error', 500);
  });
  app.get('/healthz', (c) => c.json({ status: 'ok' }, 200));

  app.use('*', async (c, next) => {
    const assertion = c.req.header('Cf-Access-Jwt-Assertion');
    const owner = assertion && await verifyAccessToken(assertion);

    if (!owner) {
      return c.json({ code: 'UNAUTHENTICATED' }, 401);
    }

    c.set('owner', owner);
    await next();
  });

  app.openapi(statusRoute, (c) => c.json({ checkedAt: new Date().toISOString() }, 200));
  app.openapi(listTodos, (c) => c.json({ todos: todos.list(c.get('owner')) }, 200));
  app.openapi(addTodo, (c) => {
    const { id, text } = c.req.valid('json');
    return c.json(todos.add(c.get('owner'), id, text), 201);
  });
  app.openapi(updateTodo, (c) => {
    const { id } = c.req.valid('param');
    const todo = todos.update(c.get('owner'), id, c.req.valid('json'));
    return todo ? c.json(todo, 200) : c.json({ code: 'TODO_NOT_FOUND' } as const, 404);
  });
  app.openapi(deleteTodo, (c) => {
    todos.remove(c.get('owner'), c.req.valid('param').id);
    return c.body(null, 204);
  });

  return app;
}
