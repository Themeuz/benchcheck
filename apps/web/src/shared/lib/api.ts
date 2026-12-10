import type { ApiErrorDto } from '@benchcheck/contracts';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorDto['error']['code'],
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }

  get issues(): Array<{ path: string; message: string }> {
    const d = this.details as { issues?: Array<{ path: string; message: string }> } | undefined;
    return d?.issues ?? [];
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  return readResponse<T>(response);
}

async function readResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload: unknown = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const err = (payload as ApiErrorDto | undefined)?.error;
    throw new ApiError(
      response.status,
      err?.code ?? 'INTERNAL',
      err?.message ?? 'Não foi possível falar com o servidor local. Ele está rodando?',
      err?.details,
    );
  }
  return payload as T;
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T>(url: string, body: unknown) => request<T>('PUT', url, body),
  patch: <T>(url: string, body: unknown) => request<T>('PATCH', url, body),
  delete: <T = void>(url: string) => request<T>('DELETE', url),
  upload: <T>(url: string, file: File) =>
    fetch(url, { method: 'POST', headers: { 'Content-Type': file.type }, body: file }).then(
      readResponse<T>,
    ),
  text: (url: string) => request<string>('GET', url),
};

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Algo deu errado.';
