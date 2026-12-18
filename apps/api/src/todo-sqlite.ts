import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type {
  Todo, TodoChange, TodoListSnapshot, TodoPage, TodoPages, TodoRepository, TodoSnapshot,
} from './todo-repository.ts';

const pageSize = 50;
const todoDates = 'created_at AS createdAt, completed_at AS completedAt, archived_at AS archivedAt, today_on AS todayOn';

export class SqliteTodoRepository implements TodoRepository {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path, { timeout: 2000 });

    try {
      this.transaction('BEGIN IMMEDIATE', () => {
        const version = this.db.prepare('PRAGMA user_version').get()?.user_version;
        // Version 2 uses the same tables as version 1 with different indexes.
        if (version !== 0 && version !== 1 && version !== 2) {
          throw new Error(`Unsupported TODO database version: ${version}`);
        }

        if (version === 0) this.db.exec(`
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
        this.db.exec(`
          CREATE INDEX IF NOT EXISTS todos_active_by_position ON todos (owner, position) WHERE archived_at IS NULL;
          CREATE INDEX IF NOT EXISTS todos_by_archive ON todos (owner, archived_at DESC, id DESC) WHERE archived_at IS NOT NULL;
          CREATE TABLE IF NOT EXISTS todo_creation_titles (
            owner TEXT NOT NULL,
            id TEXT NOT NULL,
            title_hash TEXT NOT NULL,
            PRIMARY KEY (owner, id),
            FOREIGN KEY (owner, id) REFERENCES todos (owner, id)
          ) STRICT;
        `);
      });
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  async read(owner: string, id: string): Promise<TodoSnapshot> {
    return this.transaction('BEGIN', () => {
      const rows = this.db.prepare(`
        SELECT id, title, position, ${todoDates}
        FROM todos WHERE owner = ? AND archived_at IS NULL
        UNION ALL
        SELECT id, title, position, ${todoDates}
        FROM todos WHERE owner = ? AND id = ? AND archived_at IS NOT NULL
        ORDER BY position
      `).all(owner, owner, id) as (Todo & { position: number })[];
      const creationTitle = this.db.prepare(`
        SELECT title_hash FROM todo_creation_titles WHERE owner = ? AND id = ?
      `).get(owner, id) as { title_hash: string } | undefined;

      return {
        revision: this.readRevision(owner),
        items: rows.map(({ position, ...todo }) => ({ position, todo })),
        creationTitleHash: creationTitle?.title_hash ?? null,
      };
    });
  }

  async readPages(owner: string, today: string, pages: TodoPages): Promise<TodoListSnapshot> {
    return this.transaction('BEGIN', () => ({
      revision: this.readRevision(owner),
      backlog: this.readPage(owner, pages.backlog, 'archived_at IS NULL AND today_on IS NOT ?', 'position', [today]),
      selected: this.readPage(owner, pages.selected, 'archived_at IS NULL AND today_on = ?', 'position', [today]),
      archive: this.readPage(owner, pages.archive, 'archived_at IS NOT NULL', 'archived_at DESC, id DESC', []),
    }));
  }

  async write(owner: string, revision: number, changes: TodoChange[]): Promise<boolean> {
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
          title = CASE WHEN ? THEN excluded.title ELSE todos.title END,
          position = excluded.position, completed_at = excluded.completed_at,
          archived_at = excluded.archived_at, today_on = excluded.today_on
      `);
      const rememberCreationTitle = this.db.prepare(`
        INSERT INTO todo_creation_titles (owner, id, title_hash) VALUES (?, ?, ?)
        ON CONFLICT (owner, id) DO NOTHING
      `);
      for (const { todo, position, previousTitleHash } of changes) {
        save.run(owner, todo.id, todo.title, position, todo.createdAt,
          todo.completedAt, todo.archivedAt, todo.todayOn, previousTitleHash === undefined ? 0 : 1);
        if (previousTitleHash !== undefined) rememberCreationTitle.run(owner, todo.id, previousTitleHash);
      }
      return true;
    });
  }

  close() {
    this.db.close();
  }

  private readPage(owner: string, requestedPage: number | undefined, filter: string, order: string, params: string[]): TodoPage {
    const where = `WHERE owner = ? AND ${filter}`;
    const total = Number(this.db.prepare(`SELECT count(*) AS total FROM todos ${where}`).get(owner, ...params)?.total);
    const page = Math.min(requestedPage ?? 1, Math.max(1, Math.ceil(total / pageSize)));
    // Bound responses even for long titles saved before creation had a length limit.
    const items = this.db.prepare(`
      SELECT id, CASE WHEN length(title) > 1024 THEN substr(title, 1, 1023) || '…' ELSE title END AS title,
             ${todoDates}
      FROM todos ${where} ORDER BY ${order} LIMIT ? OFFSET ?
    `).all(owner, ...params, pageSize, (page - 1) * pageSize) as Todo[];
    return { items, page, pageSize, total };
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
