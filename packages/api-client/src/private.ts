import createClient from 'openapi-fetch';
import type { components, paths } from './generated/private';

export type Todo = components['schemas']['Todo'];

export function createPrivateApiClient(baseUrl: string, assertion: string) {
  return createClient<paths>({
    baseUrl,
    headers: { 'Cf-Access-Jwt-Assertion': assertion },
    redirect: 'error',
  });
}
