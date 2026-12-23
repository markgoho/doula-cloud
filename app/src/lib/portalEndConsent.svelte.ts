import { RefusalError } from './formErrors.js';

/**
 * A save that would end a Client's portal access is refused until the Staff
 * member says so (#4318). `run` sends it, asks on that refusal, and sends it
 * again confirmed. The dialog that asks binds `open` and calls `confirm`.
 */
export class PortalEndConsent {
	#isOpen = $state(false);
	#answer: ((isConfirmed: boolean) => void) | undefined;
	message = $state('');

	#settle(isConfirmed: boolean): void {
		const answer = this.#answer;
		this.#answer = undefined;
		answer?.(isConfirmed);
	}

	get open(): boolean {
		return this.#isOpen;
	}

	/**
	Closing by Cancel or Escape is the answer "no".
	*/
	set open(isOpen: boolean) {
		this.#isOpen = isOpen;
		if (!isOpen) this.#settle(false);
	}

	confirm(): void {
		this.#settle(true);
	}

	/**
	`undefined` when the Staff member chose not to save.
	*/
	async run<T>(send: (isEndConfirmed: boolean) => Promise<T>): Promise<T | undefined> {
		try {
			return await send(false);
		} catch (error) {
			if (!(error instanceof RefusalError) || error.code !== 'PORTAL_ACCESS_WOULD_END') throw error;
			this.message = error.message;
			const answer = await new Promise<boolean>((resolve) => {
				this.#answer = resolve;
				this.#isOpen = true;
			});
			return answer ? send(true) : undefined;
		}
	}
}

export const portalEnd = new PortalEndConsent();
