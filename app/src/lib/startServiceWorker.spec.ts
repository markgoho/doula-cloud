import { describe, expect, it, vi } from 'vitest';
import { installWorker, startServiceWorker } from './startServiceWorker.js';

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

const registration = (workers: Partial<Record<'active' | 'waiting' | 'installing', unknown>>) =>
	workers as ServiceWorkerRegistration;
const workerIn = (state: string) => Object.assign(new EventTarget(), { state });

const container = (found: ServiceWorkerRegistration | undefined, registered = registration({})) => ({
	getRegistration: vi.fn(async () => found),
	register: vi.fn(async () => registered)
});

describe('installWorker', () => {
	it('uses the worker already active, with no new install', async () => {
		const active = registration({ active: {} });
		const serviceWorker = container(active);

		await expect(installWorker(serviceWorker)).resolves.toBe(active);
		expect(serviceWorker.register).not.toHaveBeenCalled();
	});

	it.each(['installing', 'waiting'] as const)('joins a worker that is %s', async (place) => {
		const worker = workerIn('installing');
		const found = registration({ [place]: worker });
		const serviceWorker = container(found);
		const installed = installWorker(serviceWorker);
		await Promise.resolve();
		worker.state = 'installed';
		worker.dispatchEvent(new Event('statechange'));
		worker.state = 'activating';
		worker.dispatchEvent(new Event('statechange'));

		await expect(installed).resolves.toBe(found);
		expect(serviceWorker.register).not.toHaveBeenCalled();
	});

	it('registers again over a registration left with no worker', async () => {
		const registered = registration({ active: {} });
		const serviceWorker = container(registration({}), registered);

		await expect(installWorker(serviceWorker)).resolves.toBe(registered);
		expect(serviceWorker.register).toHaveBeenCalledWith('/service-worker.js', { type: 'module' });
	});

	it('gives nothing where the install failed, the browser refuses, or no worker came', async () => {
		const failed = registration({ installing: workerIn('redundant') });
		await expect(installWorker(container(failed))).resolves.toBeUndefined();
		await expect(installWorker(container(undefined))).resolves.toBeUndefined();
		await expect(
			installWorker({ ...container(undefined), register: () => Promise.reject(new Error('blocked')) })
		).resolves.toBeUndefined();
	});
});
