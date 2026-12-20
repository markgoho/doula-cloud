import { expect, it } from 'vitest';
import { parseJson, readJson } from './readJson.js';

it('reads a response body as the type the caller names', async () => {
	const body = await readJson<{ name: string }>(Response.json({ name: 'Maya' }));
	expect(body.name).toBe('Maya');
});

it('parses text as the type the caller names', () => {
	expect(parseJson<{ id: string }>('{"id":"c1"}').id).toBe('c1');
});
