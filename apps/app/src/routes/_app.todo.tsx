import type { Todo } from '@cfla/api-client/private';
import { createFileRoute, Link } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { useRef, useState, type KeyboardEvent } from 'react';
import { readTodos, writeTodo, type TodoChange } from '../lib/todos.server';
import '../styles/todo.css';

const getTodos = createServerFn({ method: 'GET' }).handler(() => readTodos());
const changeTodo = createServerFn({ method: 'POST' })
  .validator((change: TodoChange) => change)
  .handler(({ data }) => writeTodo(data));

const errors = {
  unauthenticated: 'Cloudflare Access でログインしてください。',
  unavailable: '保存できませんでした。もう一度お試しください。',
  invalid: 'タスクは1行、500文字以内で入力してください。',
  notFound: 'タスクが見つかりません。ページを再読み込みしてください。',
};

export const Route = createFileRoute('/_app/todo')({
  loader: () => getTodos(),
  headers: () => ({ 'Cache-Control': 'no-store' }),
  head: () => ({ meta: [{ title: 'ToDo | app.cfla.tech' }] }),
  component: TodosPage,
});

function TodosPage() {
  const result = Route.useLoaderData();

  return (
    <section className="todo-page">
      <header className="todo-header">
        <Link to="/">トップ</Link>
        <h1>ToDo</h1>
      </header>
      {result.state === 'ok' && <TodoList initialTodos={result.todos} />}
      {result.state === 'unauthenticated' && <p>{errors.unauthenticated}</p>}
      {result.state === 'unavailable' && <p>タスクを読み込めませんでした。ページを再読み込みしてください。</p>}
    </section>
  );
}

function TodoList({ initialTodos }: { initialTodos: Todo[] }) {
  const [list, setList] = useState({ source: initialTodos, items: initialTodos });
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const input = useRef<HTMLInputElement>(null);
  const attempt = useRef<{ id: string; text: string } | undefined>(undefined);

  if (list.source !== initialTodos) {
    setList({ source: initialTodos, items: initialTodos });
  }

  function applyTodo(todo: Todo) {
    setList((current) => ({
      ...current,
      items: current.items.some(({ id }) => id === todo.id)
        ? current.items.map((item) => item.id === todo.id ? todo : item)
        : [...current.items, todo],
    }));
    setCopyStatus('idle');
  }

  function removeTodo(id: string) {
    setList((current) => ({ ...current, items: current.items.filter((item) => item.id !== id) }));
    setCopyStatus('idle');
  }

  async function addTodo() {
    const value = text.trim();
    if (!value || adding) return;

    setAdding(true);
    setError('');
    input.current?.focus();
    // Keep the same ID if the save succeeded but the response was lost.
    try {
      if (attempt.current?.text !== value) {
        attempt.current = { id: createTodoId(), text: value };
      }
      const result = await submitChange({ type: 'add', ...attempt.current });
      if (result.state === 'saved') {
        applyTodo(result.todo);
        setText('');
        attempt.current = undefined;
      } else if (result.state !== 'removed') {
        setError(errors[result.state]);
      }
    } catch {
      setError(errors.unavailable);
    } finally {
      setAdding(false);
    }
  }

  async function copyMarkdown() {
    try {
      await navigator.clipboard.writeText(toMarkdown(list.items));
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
    }
  }

  return (
    <>
      <div className="todo-entry">
        <input
          ref={input} className="todo-input" aria-label="新しいタスク" placeholder="新しいタスク"
          value={text} maxLength={500} readOnly={adding} enterKeyHint="go"
          onChange={(event) => { setText(event.target.value); setError(''); }}
          onKeyDown={(event) => onEnter(event, addTodo)}
        />
        <button type="button" className="todo-primary" onClick={addTodo} disabled={adding || !text.trim()}>
          {adding ? '保存中' : '追加'}
        </button>
      </div>
      {error && <p className="todo-error" role="alert">{error}</p>}
      {list.items.length ? (
        <>
          <ul className="todo-list">
            {list.items.map((todo) => <TodoRow key={todo.id} todo={todo} onSave={applyTodo} onRemove={removeTodo} />)}
          </ul>
          <footer className="todo-footer">
            <button type="button" className="todo-secondary" onClick={copyMarkdown}>Markdownでコピー</button>
            <span role="status">
              {copyStatus === 'copied' && 'Markdownをコピーしました。'}
              {copyStatus === 'manual' && '下の欄からMarkdownをコピーできます。'}
            </span>
            {copyStatus === 'manual' && (
              <textarea className="todo-input" aria-label="コピー用Markdown" rows={4} readOnly
                value={toMarkdown(list.items)} onFocus={(event) => event.currentTarget.select()} />
            )}
          </footer>
        </>
      ) : <p className="todo-empty">タスクはまだありません。</p>}
    </>
  );
}

function toMarkdown(todos: Todo[]) {
  return todos.map(({ text, completed }) => `- [${completed ? 'x' : ' '}] ${text}`).join('\n');
}

function createTodoId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();

  // The VPN development URL uses HTTP, where only getRandomValues is available.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function TodoRow({ todo, onSave, onRemove }: {
  todo: Todo;
  onSave: (todo: Todo) => void;
  onRemove: (id: string) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const [pending, setPending] = useState(false);
  const [optimisticCheck, setOptimisticCheck] = useState<boolean>();
  const [error, setError] = useState('');
  const menu = useRef<HTMLDetailsElement>(null);
  const checked = optimisticCheck ?? todo.completed;

  async function save(change: TodoChange, closeEditor = false) {
    if (pending) return;
    setPending(true);
    setError('');
    const result = await submitChange(change);
    if (result.state === 'saved') {
      onSave(result.todo);
      if (closeEditor) setDraft(undefined);
    } else if (result.state === 'removed') {
      onRemove(todo.id);
    } else {
      setError(errors[result.state]);
    }
    setOptimisticCheck(undefined);
    setPending(false);
  }

  function saveDraft() {
    const text = draft?.trim();
    if (!text || pending) return;
    if (text === todo.text) {
      setDraft(undefined);
      setError('');
      return;
    }
    void save({ type: 'update', id: todo.id, patch: { text } }, true);
  }

  return (
    <li className="todo-item">
      <div className="todo-row">
        <label className="todo-check">
          <input
            type="checkbox" checked={checked} disabled={pending} aria-label={todo.text}
            onChange={(event) => {
              const completed = event.target.checked;
              setOptimisticCheck(completed);
              void save({ type: 'update', id: todo.id, patch: { completed } });
            }}
          />
        </label>
        {draft === undefined ? (
          <button
            type="button" className="todo-text" data-completed={checked} disabled={pending}
            onClick={() => { setDraft(todo.text); setError(''); }}
          >{todo.text}</button>
        ) : (
          <div className="todo-edit">
            <input
              autoFocus className="todo-input" aria-label="タスクを編集" value={draft}
              maxLength={500} readOnly={pending} enterKeyHint="done"
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                onEnter(event, saveDraft);
                if (event.key === 'Escape' && !event.nativeEvent.isComposing && !pending) setDraft(undefined);
              }}
            />
            <div className="todo-edit-actions">
              <button type="button" className="todo-primary" onClick={saveDraft} disabled={pending || !draft.trim()}>保存</button>
              <button type="button" className="todo-secondary" disabled={pending} onClick={() => { setDraft(undefined); setError(''); }}>
                キャンセル
              </button>
            </div>
          </div>
        )}
        <details className="todo-menu" ref={menu}>
          <summary aria-label={`${todo.text}のメニュー`}>⋯</summary>
          <button type="button" className="todo-delete" disabled={pending} onClick={() => {
            if (menu.current) menu.current.open = false;
            void save({ type: 'remove', id: todo.id });
          }}>削除</button>
        </details>
      </div>
      {error && <p className="todo-error" role="alert">{error}</p>}
    </li>
  );
}

function onEnter(event: KeyboardEvent<HTMLInputElement>, action: () => void) {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
    event.preventDefault();
    action();
  }
}

async function submitChange(change: TodoChange) {
  try {
    return await changeTodo({ data: change });
  } catch {
    return { state: 'unavailable' } as const;
  }
}
