import type { BffRoutes } from './bff.generated.js';

type PathParameters<Path extends string> = Path extends `${string}{${infer Name}}${infer Rest}`
	? { [K in Name]: string } & PathParameters<Rest>
	: unknown;

/**
The `{wildcards}` a route's path names, each filled by the caller.
*/
export type RouteParameters<R extends keyof BffRoutes> = R extends `${string} ${infer Path}`
	? PathParameters<Path>
	: never;

/**
 * The request for a route the BFF declares (ADR-0081): its method and its path
 * with the wildcards filled in, from the one string that also gives the type of
 * what it answers with. `fetcher(...routeRequest(route, parameters))`, then
 * `readRoute(route, response)`: the path, the verb and the body type cannot
 * name different routes, and a route the BFF no longer declares fails the type
 * check here, not in a browser.
 */
export function routeRequest<R extends keyof BffRoutes>(
	route: R,
	parameters: RouteParameters<R>,
	init?: RequestInit
): [path: string, init?: RequestInit] {
	const [method, template] = route.split(' ') as [string, string];
	const values = parameters as Record<string, string>;
	const path = template.replaceAll(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(String(values[name])));
	return method === 'GET' && !init ? [path] : [path, { ...init, method }];
}

/**
 * Reads a response body as the type the route answers with. A typed cast, as
 * `readJson` is: what makes it right is the route's declaration in `api/`.
 */
export async function readRoute<R extends keyof BffRoutes>(
	_route: R,
	source: { json(): Promise<unknown> }
): Promise<BffRoutes[R]> {
	const body: unknown = await source.json();
	return body as BffRoutes[R];
}
