import { expect, it } from 'vitest';
import type { ClientCreateResponse } from './bff.generated.js';
import { readRoute, readRouteAlso, routePath, routeRequest } from './bffRoute.js';

it('fills a route path from its params and takes the method from the route', () => {
	const [path, init] = routeRequest('PUT /api/practices/{practiceId}/timezone', { practiceId: 'p1' }, { body: '{}' });
	expect(path).toBe('/api/practices/p1/timezone');
	expect(init).toEqual({ method: 'PUT', body: '{}' });
});

it('fills every wildcard a path names and escapes what is put in', () => {
	const [path, init] = routeRequest(
		'GET /api/practices/{practiceId}/clients/{clientId}/erasure',
		{ practiceId: 'p 1', clientId: 'c/1' }
	);
	expect(path).toBe('/api/practices/p%201/clients/c%2F1/erasure');
	expect(init).toBeUndefined();
});

it('keeps the init a GET is given', () => {
	const [, init] = routeRequest('GET /api/practices/{practiceId}/timezone', { practiceId: 'p1' }, { headers: { A: 'b' } });
	expect(init).toEqual({ headers: { A: 'b' }, method: 'GET' });
});

it('puts a query after the path, and nothing when the query is empty', () => {
	const route = 'GET /api/practices/{practiceId}/timezone';
	expect(routePath(route, { practiceId: 'p1' }, new URLSearchParams({ cursor: 'a b' }))).toBe('/api/practices/p1/timezone?cursor=a+b');
	expect(routePath(route, { practiceId: 'p1' }, new URLSearchParams())).toBe('/api/practices/p1/timezone');
	expect(routePath(route, { practiceId: 'p1' })).toBe('/api/practices/p1/timezone');
});

it('refuses a route whose wildcard the caller leaves out, and a parameter the route does not name', () => {
	expect(() => {
		// @ts-expect-error -- `practiceId` is the route's wildcard and is missing
		routePath('GET /api/practices/{practiceId}/timezone', {});
		// @ts-expect-error -- `clientId` is a wildcard of another route
		routePath('GET /api/practices/{practiceId}/timezone', { practiceId: 'p1', clientId: 'c1' });
		// @ts-expect-error -- a route with two wildcards needs both
		routePath('GET /api/practices/{practiceId}/clients/{clientId}/erasure', { practiceId: 'p1' });
		// @ts-expect-error -- the BFF knows `care_plan`; `care-plan` is the screen's address for it
		routePath('GET /api/practices/{practiceId}/plan-templates/{planType}', { practiceId: 'p1', planType: 'care-plan' });
		// @ts-expect-error -- a PUT route is not read by a stream
		routePath('PUT /api/practices/{practiceId}/timezone', { practiceId: 'p1' });
	}).not.toThrow();
});

it('reads a body as what the route answers with', async () => {
	const body = await readRoute('GET /api/practices/{practiceId}/timezone', Response.json({ timezone: 'America/New_York' }));
	expect(body.timezone).toBe('America/New_York');
});

it('names a route that answers no body and a route that answers a download, and reads neither as JSON', () => {
	const [path, init] = routeRequest('DELETE /api/practices/{practiceId}/deletion', { practiceId: 'p1' });
	expect(path).toBe('/api/practices/p1/deletion');
	expect(init).toEqual({ method: 'DELETE' });
	expect(
		routePath('GET /api/portal/engagements/{engagementId}/messages/{messageId}/attachment', { engagementId: 'e1', messageId: 'm1' })
	).toBe('/api/portal/engagements/e1/messages/m1/attachment');
	expect(() => {
		// @ts-expect-error -- a route with no body is not read as JSON
		void readRoute('DELETE /api/practices/{practiceId}/deletion', Response.json({}));
		// @ts-expect-error -- a download is not read as JSON
		void readRoute('GET /api/portal/engagements/{engagementId}/messages/{messageId}/attachment', Response.json({}));
	}).not.toThrow();
});

it('reads the other body a route declares as the type that route names', async () => {
	const conflict = await readRouteAlso(
		'POST /api/practices/{practiceId}/clients',
		Response.json({ message: 'a match', code: 'CONFLICT', conflict: { matches: [] } }, { status: 409 })
	);
	expect(conflict.conflict?.matches).toEqual([]);
});

it('refuses a route that declares no other body, and a body the route answers with', () => {
	expect(() => {
		// @ts-expect-error -- the timezone read declares no other body
		void readRouteAlso('GET /api/practices/{practiceId}/timezone', Response.json({}));
		// @ts-expect-error -- ClientCreateResponse is the other body, not what 'POST /clients' answers with
		const answer: Awaited<ReturnType<typeof readRoute<'POST /api/practices/{practiceId}/clients'>>> = {} as ClientCreateResponse;
		void answer;
	}).not.toThrow();
});
