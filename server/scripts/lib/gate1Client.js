/**
 * Minimal JSON client used by scripts/gate1Check.js.
 *
 * Kept in its own module so the gate script stays a readable list of gate items, and so
 * the same timeout/error semantics are reused by every HTTP step.
 */

const TIMEOUT_MS = 15_000;

/**
 * @param {string} baseUrl server origin, e.g. http://localhost:5000
 * @param {string} [apiKey] optional ingestion API key (production deployments)
 * @returns {{ request: (method: string, path: string, body?: unknown) => Promise<any>,
 *             send: (method: string, path: string, body?: unknown) => Promise<{status: number, body: any}> }}
 */
export function createTelemetryClient(baseUrl, apiKey = '') {
  const call = async (method, path, body) => {
    const response = await fetch(new URL(path, baseUrl), {
      method,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'content-type': 'application/json',
        ...(apiKey ? { 'x-api-key': apiKey } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const payload = await response.json().catch(() => ({}));
    return { status: response.status, body: payload };
  };

  /** Throws on any non-2xx response; returns the parsed body. */
  const request = async (method, path, body) => {
    const { status, body: payload } = await call(method, path, body);
    if (status >= 400) {
      throw new Error(`${method} ${path} -> ${status} ${payload.error?.message ?? ''}`.trim());
    }
    return payload;
  };

  /** Never throws on a non-2xx response; the caller asserts on the status. */
  const send = (method, path, body) => call(method, path, body);

  return { request, send };
}
