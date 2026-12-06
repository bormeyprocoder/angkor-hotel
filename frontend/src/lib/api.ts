export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    })
  } catch {
    throw new ApiError('Cannot reach the hotel service. Check that the backend is running.', 0)
  }

  if (response.status === 204) return undefined as T
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message =
      response.status === 502
        ? 'Hotel API is unavailable. Configure backend/.env and start it with npm.cmd --prefix backend run dev.'
        : typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
          ? body.error
          : `Request failed (${response.status}).`
    throw new ApiError(message, response.status)
  }
  return body as T
}
