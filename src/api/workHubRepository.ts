import { API_BASE_URL } from '../utils';
import type { HubWorkItem, LoginResponse, WorkHubRepository } from '../types/workHub';

// Keep the existing import path available while consumers move to the domain types module.
export type {
  HubArea,
  HubPriority,
  HubStatus,
  HubWorkItem,
  LoginResponse,
  WorkHubRepository,
} from '../types/workHub';

export class WorkHubApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = 'WorkHubApiError';
  }
}

async function readError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { detail?: string; message?: string };
    return payload.detail || payload.message || `요청 실패 (${response.status})`;
  } catch {
    return `요청 실패 (${response.status})`;
  }
}

async function authorizedFetch(path: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers });
  if (!response.ok) throw new WorkHubApiError(await readError(response), response.status);
  return response;
}

export function createApiWorkHubRepository(): WorkHubRepository {
  return {
    async login(username, password) {
      const response = await fetch(`${API_BASE_URL}/ryu/workhub/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (!response.ok) throw new WorkHubApiError(await readError(response), response.status);
      const payload = (await response.json()) as LoginResponse;
      return { token: payload.token, expires_at: payload.expires_at };
    },
    async list(token) {
      const response = await authorizedFetch('/ryu/workhub/items', token);
      const payload = (await response.json()) as { items: HubWorkItem[] };
      return Array.isArray(payload.items) ? payload.items : [];
    },
    async save(token, item) {
      const response = await authorizedFetch(
        `/ryu/workhub/items/${encodeURIComponent(item.id)}`,
        token,
        { method: 'PUT', body: JSON.stringify(item) }
      );
      return response.json() as Promise<HubWorkItem>;
    },
    async remove(token, id) {
      await authorizedFetch(`/ryu/workhub/items/${encodeURIComponent(id)}`, token, {
        method: 'DELETE',
      });
    },
  };
}
