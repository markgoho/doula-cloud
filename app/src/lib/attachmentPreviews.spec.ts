import { describe, expect, it, vi } from 'vitest';
import { previewURLs } from './attachmentPreviews.js';

const picture = { messageId: 'm1', attachmentContentType: 'image/png' };

describe('previewURLs', () => {
	it.each([
		['was refused', () => Promise.resolve(new Response('no', { status: 403 })), undefined],
		['never reached the service', () => Promise.reject(new TypeError('no signal')), new TypeError('no signal')]
	])('gives an empty URL to a picture whose read %s, and keeps the others', async (_name, fail, unreached) => {
		const read = vi.fn((messageId: string) => (messageId === 'm1' ? fail() : Promise.resolve(new Response(new Blob(['x'])))));

		const loaded = await previewURLs(read, [picture, { ...picture, messageId: 'm2' }], {});

		expect(loaded.urls.m1).toBe('');
		expect(loaded.urls.m2).toMatch(/^blob:/);
		expect(loaded.unreached).toEqual(unreached);
	});

	it('asks again for a picture that did not load, and never for one that did', async () => {
		const read = vi.fn().mockResolvedValue(new Response(new Blob(['x'])));

		await previewURLs(read, [picture, { ...picture, messageId: 'm2' }], { m1: '', m2: 'blob:held' });

		expect(read.mock.calls).toEqual([['m1']]);
	});
});
