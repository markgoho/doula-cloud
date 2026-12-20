import { expect, it } from 'vitest';
import { cursorQuery, readRoute, routeRequest } from './bffRoute.ts';

it('fills every wildcard a route names, escaped, and sends the session cookie', () => {
	const [path, init] = routeRequest('GET /api/legal-versions/{document}/{version}', { document: 'terms', version: '2026 12' });

	expect(path).toBe('/api/legal-versions/terms/2026%2012');
	expect(init).toEqual({ credentials: 'include' });
});

it('takes the verb of a route that is not a read', () => {
	const [path, init] = routeRequest('POST /api/practices/{practiceId}/deletion', { practiceId: 'p-1' });

	expect(path).toBe('/api/practices/p-1/deletion');
	expect(init).toEqual({ method: 'POST', credentials: 'include' });
});

it('names a route with no wildcard on its own', () => {
	expect(routeRequest('GET /api/system')).toEqual(['/api/system', { credentials: 'include' }]);
});

it('asks for the page after a cursor, or the first page', () => {
	expect(cursorQuery('a b')).toBe('?cursor=a%20b');
	expect(cursorQuery(undefined)).toBe('');
});

it('reads a body as what the route answers with', async () => {
	const body = await readRoute('GET /api/session', Response.json({ name: 'Mark', email: 'mark@example.test' }));

	expect(body.name).toBe('Mark');
});
