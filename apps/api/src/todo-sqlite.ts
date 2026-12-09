import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { StoredTodo, Todo, TodoRepository, TodoSnapshot } from './todo-repository.ts';

export class SqliteTodoRepository implements TodoRepository {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path, { timeout: 2000 });

    try {
      this.transaction('BEGIN IMMEDIATE', () => {
        const version = this.db.prepare('PRAGMA user_version').get()?.user_version;
        if (version === 1) return;
        if (version !== 0) throw new Error(`Unsupported TODO database version: ${version}`);

        this.db.exec(`
          CREATE TABLE todo_lists (
            owner TEXT PRIMARY KEY,
            revision INTEGER NOT NULL
          ) STRICT;
          CREATE TABLE todos (
            owner TEXT NOT NULL REFERENCES todo_lists(owner),
            id TEXT NOT NULL,
            title TEXT NOT NULL,
            position INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            completed_at TEXT,
            archived_at TEXT,
            today_on TEXT,
            PRIMARY KEY (owner, id)
          ) STRICT;
          CREATE INDEX todos_by_position ON todos (owner, position);
          PRAGMA user_version = 1;
        `);
      });
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  async read(owner: string): Promise<TodoSnapshot> {
    return this.transaction('BEGIN', () => {
      const rows = this.db.prepare(`
        SELECT id, title, position, created_at AS createdAt, completed_at AS completedAt,
               archived_at AS archivedAt, today_on AS todayOn
        FROM todos WHERE owner = ? ORDER BY position
      `).all(owner) as (Todo & { position: number })[];

      return {
        revision: this.readRevision(owner),
        items: rows.map(({ position, ...todo }) => ({ position, todo })),
      };
    });
  }

  async write(owner: string, revision: number, changes: StoredTodo[]): Promise<boolean> {
    return this.transaction('BEGIN IMMEDIATE', () => {
      if (this.readRevision(owner) !== revision) return false;

      this.db.prepare(`
        INSERT INTO todo_lists (owner, revision) VALUES (?, ?)
        ON CONFLICT (owner) DO UPDATE SET revision = excluded.revision
      `).run(owner, revision + 1);

      const save = this.db.prepare(`
        INSERT INTO todos (owner, id, title, position, created_at, completed_at, archived_at, today_on)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (owner, id) DO UPDATE SET
          title = excluded.title, position = excluded.position,
          created_at = excluded.created_at, completed_at = excluded.completed_at,
          archived_at = excluded.archived_at, today_on = excluded.today_on
      `);
      for (const { todo, position } of changes) {
        save.run(owner, todo.id, todo.title, position, todo.createdAt,
          todo.completedAt, todo.archivedAt, todo.todayOn);
      }
      return true;
    });
  }

  close() {
    this.db.close();
  }

  private readRevision(owner: string): number {
    const row = this.db.prepare('SELECT revision FROM todo_lists WHERE owner = ?').get(owner);
    return (row?.revision as number | undefined) ?? 0;
  }

  private transaction<T>(begin: 'BEGIN' | 'BEGIN IMMEDIATE', operation: () => T): T {
    this.db.exec(begin);
    try {
      const result = operation();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw error;
    }
  }
}

export function openTodoRepository() {
  const path = process.env.TODO_DB_PATH || fileURLToPath(new URL('../.data/todos.sqlite', import.meta.url));
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  return new SqliteTodoRepository(path);
}
