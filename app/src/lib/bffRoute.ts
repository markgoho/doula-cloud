import type { BffAlsoBodies, BffRoutes, PlansType } from './bff.generated.js';
import { readJson } from './readJson.js';

/**
The wildcards that take a closed set of values, each with the BFF's own type; every other is a `string`.
*/
interface ClosedParameters {
	planType: PlansType;
}

type PathParameters<Path extends string> = Path extends `${string}{${infer Name}}${infer Rest}`
	? { [K in Name]: K extends keyof ClosedParameters ? ClosedParameters[K] : string } & PathParameters<Rest>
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
	init?: RequestInit,
	query?: URLSearchParams
): [path: string, init?: RequestInit] {
	const [method, template] = route.split(' ') as [string, string];
	const values = parameters as Record<string, string>;
	const path = template.replaceAll(/\{(\w+)\}/g, (_, name: string) => encodeURIComponent(String(values[name])));
	const search = query?.toString();
	const target = search ? `${path}?${search}` : path;
	return method === 'GET' && !init ? [target] : [target, { ...init, method }];
}

/**
The body of a list POST that takes a cursor and nothing else.
*/
export function cursorBody(cursor: string): RequestInit {
	return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cursor }) };
}

/**
The routes that answer with a JSON body. A route that answers nothing is `void`
in `BffRoutes` and a download is `Blob`; neither is read with `readRoute`.
*/
export type JsonRoute = {
	[R in keyof BffRoutes]: BffRoutes[R] extends void | Blob ? never : R;
}[keyof BffRoutes];

export type GetRoute =Extract<keyof BffRoutes, `GET ${string}`>;

/**
 * The address of a GET route, with its wildcards filled in and the query
 * string, if any, after it.
 */
export function routePath<R extends GetRoute>(route: R, parameters: RouteParameters<R>, query?: URLSearchParams): string {
	return routeRequest(route, parameters, undefined, query)[0];
}

/**
 * Reads a response body as the type the route answers with, through the one cast; what
 * makes it right is the route's declaration in `api/`.
 */
export function readRoute<R extends JsonRoute>(
	_route: R,
	source: { json(): Promise<unknown> }
): Promise<BffRoutes[R]> {
	return readJson<BffRoutes[R]>(source);
}

/**
 * Reads the other body a route is declared to send (`.Also` in `api/`): the
 * 409 that carries the matches, the contractor's cut of an Invoice list. The
 * caller says which by the status or the role it tested, as the route's
 * declaration names the type and not the condition.
 */
export function readRouteAlso<R extends keyof BffAlsoBodies>(
	_route: R,
	source: { json(): Promise<unknown> }
): Promise<BffAlsoBodies[R]> {
	return readJson<BffAlsoBodies[R]>(source);
}
