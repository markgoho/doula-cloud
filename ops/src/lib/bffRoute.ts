import type { BffRoutes } from './bff.generated.js';

type PathParameters<Path extends string> = Path extends `${string}{${infer Name}}${infer Rest}`
	? { [K in Name]: string } & PathParameters<Rest>
	: unknown;

type RouteParameters<R extends keyof BffRoutes> = R extends `${string} ${infer Path}` ? PathParameters<Path> : never;

type ParameterArguments<R extends keyof BffRoutes> = keyof RouteParameters<R> extends never ? [] : [parameters: RouteParameters<R>];

/**
 * The request for a route doula-ops declares (ADR-0081): its path with the
 * wildcards filled in and the session cookie, from the one string that also
 * gives the type of what it answers with. The verb is the route's, so a read
 * cannot be sent as a write, and a route doula-ops no longer declares fails
 * the type check here, not in a browser.
 */
export function routeRequest<R extends keyof BffRoutes>(
	route: R,
	...[parameters]: ParameterArguments<R>
): [path: string, init: RequestInit] {
	const [method, template] = route.split(' ') as [string, string];
	const values = (parameters ?? {}) as Record<string, string>;
	const path = template.replaceAll(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(String(values[name])));
	return [path, method === 'GET' ? { credentials: 'include' } : { method, credentials: 'include' }];
}

export function cursorQuery(cursor: string | undefined): string {
	return cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
}

/**
 * Reads a response body as the type the route answers with. A typed cast, as
 * `readJson` is: what makes it right is the route's declaration in `api/`.
 */
export async function readRoute<R extends keyof BffRoutes>(_route: R, source: { json(): Promise<unknown> }): Promise<BffRoutes[R]> {
	const body: unknown = await source.json();
	return body as BffRoutes[R];
}
