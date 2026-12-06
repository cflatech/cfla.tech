import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdtemp, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { backup, DatabaseSync } from 'node:sqlite';
import { pipeline } from 'node:stream/promises';

const path = process.env.TODO_DB_PATH ?? '.data/todos.sqlite';
const action = process.argv[2];

if (action === 'backup') {
  const directory = await mkdtemp(join(tmpdir(), 'cfla-todos-backup-'));
  const copy = join(directory, 'todos.sqlite');

  try {
    const source = new DatabaseSync(path, { readOnly: true, timeout: 1000 });
    try {
      await backup(source, copy);
    } finally {
      source.close();
    }
    await pipeline(createReadStream(copy), process.stdout);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
} else if (action === 'restore') {
  if (['-journal', '-wal', '-shm'].some((suffix) => existsSync(`${path}${suffix}`))) {
    throw new Error('SQLite journal files exist. Start and cleanly stop the private API before restoring.');
  }

  const directory = await mkdtemp(join(dirname(path), '.todo-restore-'));
  const copy = join(directory, 'todos.sqlite');

  try {
    await pipeline(process.stdin, createWriteStream(copy, { mode: 0o600 }));
    const source = new DatabaseSync(copy, { readOnly: true });
    try {
      if (source.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok') {
        throw new Error('The SQLite backup failed its integrity check.');
      }
      source.prepare('SELECT owner_id, id, text, completed, created_at FROM todos LIMIT 0').all();
    } finally {
      source.close();
    }
    await rename(copy, path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
} else {
  throw new Error('Usage: todo-backup backup > todos.sqlite | todo-backup restore < todos.sqlite');
}
