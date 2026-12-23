/**
Builds a fake Response for a spec's mocked fetcher. Vitest runs specs in
Node, with no real HTTP response to hand back -- this builds just enough
of a Response's shape (ok/status/headers/text/json) for #lib/api.ts's
callers to read. status defaults to 200; pass a non-2xx status for a
refusal, and headers for one that carries any (Retry-After).
*/
export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
	return {
		ok: status >= 200 && status < 300,
		status,
		headers: new Headers(headers),
		text: () => Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)),
		json: () => Promise.resolve(body),
		clone: () => jsonResponse(body, status, headers)
	} as Response;
}

// The JSON text a spec's mocked fetcher was sent; '' when the body is not a string.
export function bodyText(init: RequestInit | null | undefined): string {
	return typeof init?.body === 'string' ? init.body : '';
}

// The URL a spec's mocked fetcher was called with, whichever form the caller passed.
export function urlText(input: unknown): string {
	if (typeof input === 'string') return input;
	if (input instanceof URL) return input.href;
	if (input instanceof Request) return input.url;
	return '';
}
