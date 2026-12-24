type WorkerContainer = Pick<ServiceWorkerContainer, 'getRegistration' | 'register'>;

function registerWorker(serviceWorker: Pick<WorkerContainer, 'register'>): Promise<ServiceWorkerRegistration> {
	return serviceWorker.register('/service-worker.js', { type: 'module' });
}

/**
Registers the service worker once the first screen is drawn. SvelteKit's own
registration runs at the page's `load`, which is before this app has drawn
anything, so on a slow connection a first visit's screen would share it with
the worker's downloads (#1929).

A worker that takes over an open page came with a new build, so the page asks
which version is out now and not at the next poll: its next navigation is then
a full page load into the new build.
*/
export async function startServiceWorker(
	{ serviceWorker }: { serviceWorker?: Pick<ServiceWorkerContainer, 'addEventListener' | 'register'> },
	onNewWorker: () => void
): Promise<void> {
	if (!serviceWorker) return;
	serviceWorker.addEventListener('controllerchange', () => onNewWorker());
	try {
		await registerWorker(serviceWorker);
	} catch {
		// A browser that refuses a worker runs the app without one.
	}
}

/**
The registration once its worker is active, starting the install again where the
last one failed. Undefined once this install fails, which `serviceWorker.ready`
never says (#4473).
*/
export async function installWorker(serviceWorker: WorkerContainer): Promise<ServiceWorkerRegistration | undefined> {
	try {
		// Looked up first: a `register` made during an install waits behind it,
		// and would start a second install after the first one failed.
		const found = await serviceWorker.getRegistration();
		const isStarted = found?.active ?? found?.waiting ?? found?.installing;
		const registration = found && isStarted ? found : await registerWorker(serviceWorker);
		if (registration.active) return registration;

		const worker = registration.waiting ?? registration.installing;
		if (!worker) return undefined;
		return await new Promise((resolve) => {
			const settle = () => {
				if (worker.state === 'activating' || worker.state === 'activated') resolve(registration);
				else if (worker.state === 'redundant') resolve(undefined);
			};
			worker.addEventListener('statechange', settle);
			settle();
		});
	} catch {
		return undefined;
	}
}
