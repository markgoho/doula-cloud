import { page as testPage } from 'vitest/browser';
import { practiceSession } from '../../routeFixture.js';

const many = { hasOtherDoulas: true, hasMultipleDoulas: true };

/**
 * Who the three Doula filter specs sign in as (Schedule, Clients, On call):
 * "solo" is an Owner who is the Practice's only Doula.
 */
export const readers = {
	ownerDoula: { ...practiceSession(['owner', 'doula']).session, ...many },
	admin: { ...practiceSession(['admin'], { staffId: 'staff-99' }).session, ...many },
	employed: { ...practiceSession(['doula']).session, ...many },
	contractor: { ...practiceSession(['doula']).session, ...many, isContractor: true },
	solo: { ...practiceSession(['owner', 'admin', 'doula']).session, hasOtherDoulas: false, hasMultipleDoulas: false }
};
export type Reader = keyof typeof readers;

const NOT_A_DOULA = new Set(['Needs you', 'No care yet', 'Past', 'Owes money', 'No Contract', 'Needs a Doula', 'Needing cover', 'Prenatal', 'Birth', 'Postpartum']);
const wordsOf = (box: Element) => box.textContent.trim();

const selectDrawn = () => testPage.getByRole('combobox', { name: 'Doula', exact: true });
const boxesDrawn = () =>
	testPage
		.getByRole('checkbox')
		.elements()
		.filter((box) => box.localName === 'a' && !NOT_A_DOULA.has(wordsOf(box)));

/**
 * The Doula filter as drawn: a box each up to five, or one dropdown past
 * that and while the roster is read.
 */
export const doulaFilter = {
	select: selectDrawn,
	/**
	 * What it offers, less the dropdown's "Any Doula".
	 */
	choices(): string[] {
		const [select] = selectDrawn().elements() as HTMLSelectElement[];
		return select ? [...select.options].slice(1).map((option) => option.label) : boxesDrawn().map((box) => wordsOf(box));
	},
	/**
	 * Who is on, "" for the whole Practice.
	 */
	said(): string {
		const [select] = selectDrawn().elements() as HTMLSelectElement[];
		if (select) return select.value === '' ? '' : (select.selectedOptions[0]?.label ?? '');
		return boxesDrawn()
			.filter((box) => box.getAttribute('aria-checked') === 'true')
			.map((box) => wordsOf(box))
			.join(', ');
	},
	async choose(label: string): Promise<void> {
		const select = selectDrawn();
		await (select.elements().length > 0 ? select.selectOptions(label) : testPage.getByRole('checkbox', { name: label, exact: true }).click());
	}
};
