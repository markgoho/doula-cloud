import { page, type Locator } from 'vitest/browser';
import { expect } from 'vitest';
import { defined } from './defined.js';

/*
 * A question whose answers are a `RadioGroup`, whole or typed to find: `choose`
 * takes an answer by its words or its value, as `selectOptions` does.
 */
export interface Question {
	group: Locator;
	/**
	Every answer's words, those not drawn too.
	*/
	answers: () => string[];
	value: () => string;
	holdsFocus: () => boolean;
	choose: (answer: string) => Promise<void>;
}

const wordsOf = (radio: HTMLInputElement) => defined(radio.labels)[0]!.textContent.trim();

export function question(legend: string, within: Pick<Locator, 'getByRole'> = page, nth = 0): Question {
	const group = within.getByRole('group', { name: legend, exact: true }).nth(nth);
	const radios = () => [...group.element().querySelectorAll<HTMLInputElement>('input[type=radio]')];
	return {
		group,
		answers: () => radios().map((radio) => wordsOf(radio)),
		value: () => radios().find((radio) => radio.checked)?.value ?? '',
		holdsFocus: () => group.element().contains(document.activeElement),
		async choose(answer) {
			await expect.element(group).toBeVisible();
			const wanted = defined(radios().find((radio) => radio.value === answer || wordsOf(radio) === answer));
			if (!wanted.checkVisibility()) await group.getByRole('searchbox').fill(wordsOf(wanted));
			wanted.focus();
			wanted.click();
		}
	};
}
