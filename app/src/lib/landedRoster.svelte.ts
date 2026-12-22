import type { LabeledValue } from './roles.js';

/**
 * The Doula roster a list's `load` hands over unawaited, for its Doula
 * filter. Construct it while the page initializes. A reader who is sent no
 * roster has none to wait for.
 */
export class LandedRoster {
	doulas = $state.raw<LabeledValue[]>([]);
	isLanded = $state(false);

	constructor(read: () => Promise<LabeledValue[]> | undefined) {
		$effect(() => {
			const pending = read();
			if (pending === undefined) {
				this.isLanded = true;
				return;
			}
			let isCurrent = true;
			void pending.then((options) => {
				if (!isCurrent) return;
				this.doulas = options;
				this.isLanded = true;
			});
			return () => {
				isCurrent = false;
			};
		});
	}
}
