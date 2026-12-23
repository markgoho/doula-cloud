import type { Locator } from 'vitest/browser';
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

export const optionsOf = (select: Locator) => [...(select.element() as HTMLSelectElement).options].map((option) => option.label);

export const saidBy = (select: Locator) => (select.element() as HTMLSelectElement).selectedOptions[0]?.label ?? '';
