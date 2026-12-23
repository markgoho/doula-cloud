import { describe, expect, it, vi } from 'vitest';
import { startServiceWorker } from './startServiceWorker.js';

function setup({ register = vi.fn(async () => ({}) as ServiceWorkerRegistration) } = {}) {
	const serviceWorker = Object.assign(new EventTarget(), { register });
	const onNewWorker = vi.fn();
	return { serviceWorker, register, onNewWorker };
}

describe('startServiceWorker', () => {
	it('registers the worker, and asks which version is out when a new one takes over', async () => {
		const { serviceWorker, register, onNewWorker } = setup();
		await startServiceWorker({ serviceWorker }, onNewWorker);
		expect(register).toHaveBeenCalledWith('/service-worker.js', { type: 'module' });
		expect(onNewWorker).not.toHaveBeenCalled();

		serviceWorker.dispatchEvent(new Event('controllerchange'));

		expect(onNewWorker).toHaveBeenCalledOnce();
	});

	it('leaves the app as it is where the browser refuses a worker, or has none', async () => {
		const { serviceWorker, onNewWorker } = setup({ register: vi.fn(() => Promise.reject(new Error('blocked'))) });

		await expect(startServiceWorker({ serviceWorker }, onNewWorker)).resolves.toBeUndefined();
		await expect(startServiceWorker({}, onNewWorker)).resolves.toBeUndefined();
	});
});
