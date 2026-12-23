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
		await serviceWorker.register('/service-worker.js', { type: 'module' });
	} catch {
		// A browser that refuses a worker runs the app without one.
	}
}
