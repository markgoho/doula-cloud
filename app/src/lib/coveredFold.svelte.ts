import { tick } from 'svelte';

const COVERED_SHOWN = 6;

/**
 * Tonight's covered births fold after the sixth, on On call and on the
 * Overview. Each covered row carries `data-covered`, so opening lands focus on
 * the first one it adds.
 */
export class CoveredFold<Item> {
	#isOpen = $state(false);
	#items: () => readonly Item[];
	list = $state<HTMLElement>();
	open = async (): Promise<void> => {
		this.#isOpen = true;
		await tick();
		const row = this.list!.querySelectorAll<HTMLElement>('[data-covered]')[COVERED_SHOWN]!;
		(row.querySelector('a') ?? row).focus();
	};

	constructor(items: () => readonly Item[]) {
		this.#items = items;
	}

	get shown(): readonly Item[] {
		return this.#isOpen ? this.#items() : this.#items().slice(0, COVERED_SHOWN);
	}

	get hidden(): number {
		return this.#items().length - this.shown.length;
	}

	get label(): string {
		return `Show ${this.hidden} more`;
	}
}
