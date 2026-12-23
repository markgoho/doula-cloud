const PAUSE_MS = 250;

/**
 * A search over rows already read: it applies once the typing pauses, and at
 * once when cleared. Construct it while a component initializes: it runs an
 * effect.
 */
export class SettledSearch {
	#settled = $state('');
	typed = $state('');

	constructor() {
		$effect(() => {
			const wanted = this.typed.trim();
			if (wanted === '') {
				this.#settled = '';
				return;
			}
			const timer = setTimeout(() => (this.#settled = wanted), PAUSE_MS);
			return () => clearTimeout(timer);
		});
	}

	get applied(): string {
		return this.typed.trim() === '' ? '' : this.#settled;
	}
}
