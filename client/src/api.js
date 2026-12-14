export class ApiError extends Error {
  constructor(message, { status = 0, code = 'error', field } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

async function request(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      // A cold free-tier server can take a while; don't hang forever.
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    throw new ApiError(
      err?.name === 'TimeoutError' || err?.name === 'AbortError'
        ? 'The server is taking a while to wake up. Try again in a moment.'
        : "Can't reach the server. Check your connection and try again.",
      { code: 'network' },
    );
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new ApiError(data?.error?.message || 'Something went wrong. Please try again.', {
      status: res.status,
      code: data?.error?.code,
      field: data?.error?.field,
    });
  }

  return data;
}

export const api = {
  board: () => request('/api/board'),
  checkout: (roomId) => request(`/api/rooms/${roomId}/checkout`, { method: 'POST' }),
  clean: (roomId) => request(`/api/rooms/${roomId}/clean`, { method: 'POST' }),
  checkin: (roomId, body) => request(`/api/rooms/${roomId}/checkin`, { method: 'POST', body }),
  assign: (taskId, assignee) =>
    request(`/api/tasks/${taskId}`, { method: 'PATCH', body: { assignee } }),
  complete: (taskId) => request(`/api/tasks/${taskId}/complete`, { method: 'POST' }),
  guestRequest: (roomId, text) =>
    request(`/api/rooms/${roomId}/requests`, { method: 'POST', body: { text } }),
  resolveRequest: (requestId, body) =>
    request(`/api/requests/${requestId}/resolve`, { method: 'POST', body }),
};
