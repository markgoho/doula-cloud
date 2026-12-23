const PAUSE_MS = 250;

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
