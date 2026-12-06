import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Todo = { id: string; text: string; completed: boolean };
export type TodoPatch = Partial<Pick<Todo, 'text' | 'completed'>>;

export interface TodoStore {
  list(owner: string): Todo[];
  add(owner: string, id: string, text: string): Todo;
  update(owner: string, id: string, patch: TodoPatch): Todo | undefined;
  remove(owner: string, id: string): void;
}

export function openTodoDatabase(path: string) {
  if (path !== ':memory:') {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  }
  return new DatabaseSync(path, { timeout: 1000 });
}

export function createSqliteTodoStore(database: DatabaseSync): TodoStore {
  database.exec(`
    CREATE TABLE IF NOT EXISTS todos (
      owner_id TEXT NOT NULL,
      id TEXT NOT NULL,
      text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 500),
      completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      PRIMARY KEY (owner_id, id)
    );
    CREATE INDEX IF NOT EXISTS todos_owner_order ON todos (owner_id, created_at, id);
  `);

  const list = database.prepare(`
    SELECT id, text, completed FROM todos WHERE owner_id = ? ORDER BY created_at, id
  `);
  const add = database.prepare(`
    INSERT INTO todos (owner_id, id, text) VALUES (?, ?, ?)
    ON CONFLICT (owner_id, id) DO UPDATE SET id = excluded.id
    RETURNING id, text, completed
  `);
  const update = database.prepare(`
    UPDATE todos SET text = coalesce(?, text), completed = coalesce(?, completed)
    WHERE owner_id = ? AND id = ? RETURNING id, text, completed
  `);
  const remove = database.prepare('DELETE FROM todos WHERE owner_id = ? AND id = ?');

  return {
    list: (owner) => list.all(owner).map(toTodo),
    add: (owner, id, text) => toTodo(add.get(owner, id, text)),
    update: (owner, id, { text, completed }) => {
      const row = update.get(text ?? null, completed === undefined ? null : Number(completed), owner, id);
      return row && toTodo(row);
    },
    remove: (owner, id) => { remove.run(owner, id); },
  };
}

function toTodo(row: unknown): Todo {
  const { id, text, completed } = row as { id: string; text: string; completed: number };
  return { id, text, completed: completed === 1 };
}
