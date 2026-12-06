import '@tanstack/react-start/server-only';
import { getPrivateApi } from './private-api.server';

export async function readApiStatus() {
  const api = getPrivateApi();

  if (!api) {
    return { state: 'unauthenticated' } as const;
  }

  try {
    const { data, response } = await api.GET('/api/v1/status', {
      signal: AbortSignal.timeout(6000),
    });

    if (data) {
      return { state: 'ok', checkedAt: data.checkedAt } as const;
    }

    if (response.status === 401) {
      return { state: 'unauthenticated' } as const;
    }
  } catch {
    // The API may be down or unreachable.
  }

  return { state: 'unavailable' } as const;
}
