import '@tanstack/react-start/server-only';
import type { Todo } from '@cfla/api-client/private';
import { getPrivateApi } from './private-api.server';

export type TodoChange =
  | { type: 'add'; id: string; text: string }
  | { type: 'update'; id: string; patch: Partial<Pick<Todo, 'text' | 'completed'>> }
  | { type: 'remove'; id: string };

type TodoError = 'unauthenticated' | 'unavailable' | 'invalid' | 'notFound';
type ChangeResult = { state: 'saved'; todo: Todo } | { state: 'removed' } | { state: TodoError };

export async function readTodos() {
  const api = getPrivateApi();
  if (!api) return { state: 'unauthenticated' } as const;

  try {
    const { data, response } = await api.GET('/api/v1/todos', { signal: AbortSignal.timeout(6000) });
    if (data) return { state: 'ok', todos: data.todos } as const;
    if (response.status === 401) return { state: 'unauthenticated' } as const;
  } catch {
    // The private API may be down or unreachable.
  }

  return { state: 'unavailable' } as const;
}

export async function writeTodo(change: TodoChange): Promise<ChangeResult> {
  const api = getPrivateApi();
  if (!api) return { state: 'unauthenticated' };
  if (!change || typeof change.id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(change.id)) {
    return { state: 'invalid' };
  }

  const signal = AbortSignal.timeout(6000);
  const params = { path: { id: change.id } };

  try {
    switch (change.type) {
      case 'add': {
        const { data, response } = await api.POST('/api/v1/todos', {
          body: { id: change.id, text: change.text }, signal,
        });
        return data ? { state: 'saved', todo: data } : { state: errorState(response.status) };
      }
      case 'update': {
        const { data, response } = await api.PATCH('/api/v1/todos/{id}', {
          params, body: change.patch, signal,
        });
        return data ? { state: 'saved', todo: data } : { state: errorState(response.status) };
      }
      case 'remove': {
        const { response } = await api.DELETE('/api/v1/todos/{id}', { params, signal });
        return { state: response.status === 204 ? 'removed' : errorState(response.status) };
      }
      default:
        return { state: 'invalid' };
    }
  } catch {
    return { state: 'unavailable' };
  }
}

function errorState(status: number): TodoError {
  switch (status) {
    case 400: return 'invalid';
    case 401: return 'unauthenticated';
    case 404: return 'notFound';
    default: return 'unavailable';
  }
}
