import { vi } from 'vitest';

export { apiFetchWithSession, type ApiFetchWithSession } from './apiMock.js';

export const pageState: {
	params: Record<string, string>;
	url: URL;
	data: Record<string, unknown>;
	state: object;
} = {
	params: {},
	url: new URL('https://example.test/'),
	data: {},
	state: {}
};

export { pageState as page };

export const goto = vi.fn();

export const invalidate = vi.fn();

export const refreshAll = vi.fn();

export const beforeNavigate = vi.fn();
