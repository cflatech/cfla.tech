import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi';
import type { TodoRepository } from './todo-repository.ts';
import { registerTodoRoutes } from './todo-routes.ts';

const statusRoute = createRoute({
  method: 'get',
  path: '/api/v1/status',
  operationId: 'getPrivateStatus',
  security: [{ cloudflareAccess: [] }],
  responses: {
    200: {
      description: 'API status',
      content: {
        'application/json': {
          schema: z.object({ checkedAt: z.iso.datetime() }).openapi('PrivateStatus'),
        },
      },
    },
    401: {
      description: 'Missing or invalid Cloudflare Access assertion',
      content: {
        'application/json': {
          schema: z.object({ code: z.literal('UNAUTHENTICATED') }).openapi('AuthenticationError'),
        },
      },
    },
  },
});

export type AccessTokenVerifier = (token: string) => Promise<string | null>;
export type PrivateEnv = { Variables: { todoOwner: string } };

export function createPrivateApp(
  verifyAccessToken: AccessTokenVerifier,
  todoRepository: TodoRepository,
  clock = () => new Date(),
) {
  const app = new OpenAPIHono<PrivateEnv>();

  app.openAPIRegistry.registerComponent('securitySchemes', 'cloudflareAccess', {
    type: 'apiKey',
    in: 'header',
    name: 'Cf-Access-Jwt-Assertion',
  });

  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.get('/healthz', (c) => c.json({ status: 'ok' }, 200));

  app.use('*', async (c, next) => {
    const assertion = c.req.header('Cf-Access-Jwt-Assertion');
    const owner = assertion ? await verifyAccessToken(assertion) : null;

    if (!owner) {
      return c.json({ code: 'UNAUTHENTICATED' }, 401);
    }

    c.set('todoOwner', owner);
    await next();
  });

  app.openapi(statusRoute, (c) => c.json({ checkedAt: new Date().toISOString() }, 200));
  registerTodoRoutes(app, todoRepository, clock);

  return app;
}
