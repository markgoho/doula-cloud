import { bodyText } from '#lib/testResponse.js';
import { apiFetchWithSession } from './apiMock.js';

export const sent = () =>
	apiFetchWithSession.mock.calls.map(([path, init]) => [
		init?.method ?? 'GET',
		path,
		typeof init?.body === 'string' ? (JSON.parse(bodyText(init)) as unknown) : undefined
	]);

export const settle = () =>
	new Promise((done) => {
		setTimeout(done, 20);
	});
