import process from 'node:process';
import { serve } from '@hono/node-server';
import { accessVerifierFromEnvironment } from './access.ts';
import { createPrivateApp } from './private.ts';
import { createSqliteTodoStore, openTodoDatabase } from './todo-store.ts';

const verifyAccessToken = accessVerifierFromEnvironment();

if (!verifyAccessToken) {
  throw new Error('ACCESS_TEAM_DOMAIN and ACCESS_AUDIENCE are required.');
}

const database = openTodoDatabase(process.env.TODO_DB_PATH ?? '.data/todos.sqlite');

serve({
  fetch: createPrivateApp(verifyAccessToken, createSqliteTodoStore(database)).fetch,
  hostname: '0.0.0.0',
  port: Number(process.env.PORT ?? 8788),
});
