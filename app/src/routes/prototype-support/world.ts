// PROTOTYPE (#2435): the sample Practice, and what the server would hide from support.
import { typical, session, asContractor } from '../practices/[practiceId]/engagements/[engagementId]/page.fixture.js';
import { TYPICAL_CLIENTS, TYPICAL_STAFF } from '../typicalAgency.js';
import type { HistoryEvent } from '#lib/historyEntries.js';

export const PRACTICE = 'Rooted Birth Collective';
export const ZONE = 'America/New_York';
export const GIVEN = '2026-12-26T23:40:00Z';
export const ENDS = 'Dec 29, 2026, 6:40pm';
export const OPERATOR = 'Mark Goho at DoulaCloud';

export const opened: HistoryEvent[] = [
	{ at: '2026-12-27T14:22:00Z', icon: 'x', title: 'Support access ended', who: 'Renata Alvarez' },
	{ at: '2026-12-27T14:12:00Z', icon: 'receipt', title: 'Invoices opened for Camille Boyd', who: OPERATOR },
	{ at: '2026-12-27T14:11:00Z', icon: 'users', title: 'Birth page opened for Camille Boyd', who: OPERATOR },
	{ at: '2026-12-27T14:10:00Z', icon: 'gear', title: 'Stripe and invoices opened', who: OPERATOR },
	{ at: '2026-12-27T14:09:00Z', icon: 'house', title: 'Overview opened', who: OPERATOR },
	{ at: GIVEN, icon: 'check', title: 'Support access given for 3 days', who: 'Renata Alvarez' }
];

const HIDDEN: Record<string, string> = {
	body: 'Message hidden', notes: 'Note hidden', note: 'Note hidden', prose: 'Contract terms hidden', activePaymentNote: 'Note hidden',
	email: 'Hidden', phone: '', address: 'Hidden', contactEmail: 'Hidden', text: 'Note hidden', signedName: 'Name hidden', reason: 'Hidden',
	line1: 'Hidden', line2: '', city: '', state: '', postalCode: '', street: 'Hidden', addressLine1: 'Hidden', addressLine2: '', addressLocality: '', addressRegion: '', addressPostalCode: '', addressZip: '', dateOfBirth: '', postal: '', zip: ''
};

function initialsOnly(text: string): string {
	let out = text;
	for (const { name, givenName, familyName } of TYPICAL_CLIENTS) {
		out = out.replaceAll(name, `${givenName[0]}. ${familyName[0]}.`);
	}
	return out.replaceAll('Persephone Ochieng-Whitfield', 'Renata Alvarez').replaceAll('Bartholomew Fitzgerald-Montgomery Okonkwo-Delacroix', 'Priya Raman').replaceAll('Bartholomew Featherstonehaugh-Castellanos', 'Support Person').replaceAll('Camille', 'C. B.').replaceAll('Anne-Marie Ochieng-Whitfield', 'C. B.').replaceAll('Anne-Marie', 'C. B.');
}

function hide(value: unknown, key: string, isInitials: boolean, isAnswer = false): unknown {
	if (Array.isArray(value)) return value.map((each) => hide(each, key, isInitials, isAnswer));
	if (value !== null && typeof value === 'object') {
		return Object.fromEntries(Object.entries(value).map(([name, each]) => [name, hide(each, name, isInitials, isAnswer || key === 'answers' || key === 'customFields' || key === 'fieldValues' || (name === 'value' && 'fieldId' in value))]));
	}
	if (typeof value !== 'string' || value === '') return value;
	if (isAnswer) return 'Answer hidden';
	if (key in HIDDEN) return HIDDEN[key];
	if (/(reason|terms|note)$/i.test(key) && value.includes(' ')) return 'Hidden';
	return isInitials ? initialsOnly(value) : value;
}

export const hidden = <T>(value: T, isInitials: boolean) => hide(value, '', isInitials) as T;

export function sessionOf(staffId: string) {
	const member = TYPICAL_STAFF.find((each) => each.staffId === staffId)!;
	return { ...session, practiceName: PRACTICE, staffId, roles: [...member.roles], isContractor: member.employmentType === 'contractor', flags: [] };
}

export function respondAs(staffId: string, isInitials: boolean) {
	const isOutside = sessionOf(staffId).isContractor;
	return async (path: string): Promise<Response> => {
		const answer = isOutside && path.endsWith('/contract/invoices') ? asContractor.respond!(path) : typical.respond!(path);
		const response = await answer;
		if (!response.ok) return response;
		return Response.json(hidden(await response.json(), isInitials));
	};
}
