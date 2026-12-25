import { tick } from 'svelte';
import { takeChangeFocus } from '#lib/changeFocus.js';

/**
 * How a reader who changed one fact lands back on the Client's page: what the
 * save said, beside the fact it is about, and focus on that fact's Change.
 * Taken once, while the screen is made.
 */
export interface ArrivalOnRecord {
	/**
	What a save said that is about no one fact on the page.
	*/
	outcome?: string;
	savedDetails?: { slug: string; message: string };
	savedQuestions?: { slug: string; message: string };
	/**
	The question that was changed, for a screen that only passes the reader on.
	*/
	slug?: string;
	isAtDetails: boolean;
	/**
	Puts focus where it was. `onSaved` runs once the changed row is on screen.
	*/
	land: (onSaved: () => void) => Promise<void>;
}

export function arrivalOnRecord(outcome: string | undefined): ArrivalOnRecord {
	const slug = takeChangeFocus();
	const saved = outcome && slug ? { slug, message: outcome } : undefined;
	const isQuestion = slug?.startsWith('sections') ?? false;
	return {
		slug,
		outcome: saved ? undefined : outcome,
		...(saved && (isQuestion ? { savedQuestions: saved } : { savedDetails: saved })),
		isAtDetails: slug !== undefined && !isQuestion,
		land: async (onSaved) => {
			if (!slug) return;
			await tick();
			const change = [...document.querySelectorAll<HTMLAnchorElement>('a[href*="step="]')].find(
				(link) => new URL(link.href).searchParams.get('step') === slug
			);
			if (!change) return;
			if (!outcome) {
				change.focus({ focusVisible: true });
				return;
			}
			await new Promise((settled) => { requestAnimationFrame(settled); });
			const row = change.closest('.row, .head') ?? change;
			const box = row.getBoundingClientRect();
			if (box.height > 0 && (box.top < 0 || box.bottom > innerHeight)) row.scrollIntoView({ block: 'center' });
			onSaved();
		}
	};
}
