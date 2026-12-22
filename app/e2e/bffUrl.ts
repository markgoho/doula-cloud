import type { BffRoutes } from '#lib/bff.generated.js';
import { routeRequest, type RouteParameters } from '#lib/bffRoute.js';
import { API_URL } from './ports';

/**
A BFF route's path, with its wildcards filled in: what a spec matches a response on, or sends through the app's own origin.
*/
export function bffPath<R extends keyof BffRoutes>(route: R, parameters: RouteParameters<R>): string {
	return routeRequest(route, parameters)[0];
}

/**
A BFF route's address on the local stack.
*/
export function bffUrl<R extends keyof BffRoutes>(route: R, parameters: RouteParameters<R>): string {
	return `${API_URL}${bffPath(route, parameters)}`;
}
