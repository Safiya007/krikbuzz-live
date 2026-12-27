export interface ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const finalHeaders = new Headers(headers);
  if (!finalHeaders.has('Content-Type') && rest.body) {
    finalHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    finalHeaders.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...rest, headers: finalHeaders });
  let json: Record<string, unknown> = {};
  try {
    json = (await res.json()) as Record<string, unknown>;
  } catch {
    json = {};
  }

  if (!res.ok) {
    const err = new Error(
      typeof json.error === 'string'
        ? json.error
        : typeof json.reason === 'string'
        ? json.reason
        : `Request failed (${res.status})`
    ) as ApiError;
    err.status = res.status;
    err.data = json;
    throw err;
  }

  return json as T;
}
