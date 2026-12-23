import { canNarrowToMine, hasDoulaChoice, isDoula, type LabeledValue, type RoleSession } from './roles.js';

/**
 * Whose work a list is narrowed to (#3680, #3763): the reader's own, one
 * Doula's, or neither for the whole Practice's. The address says it as
 * `?mine=true` and `?doula=<id>`.
 */
export interface DoulaNarrowing {
	isMine: boolean;
	doula: string;
}

export const EVERY_DOULA: DoulaNarrowing = { isMine: false, doula: '' };

/**
 * The parameters that name a narrowing, for a held read's `holdSearch`.
 */
export const DOULA_PARAMETERS = ['mine', 'doula'] as const;

type NarrowingSession = RoleSession & { hasOtherDoulas?: boolean; hasMultipleDoulas?: boolean; staffId?: string };

export function doulaNarrowingOf(search: Pick<URLSearchParams, 'get'>, session: NarrowingSession): DoulaNarrowing {
	return { isMine: canNarrowToMine(session) && search.get('mine') === 'true', doula: search.get('doula') ?? '' };
}

/**
 * What choosing a Doula in the filter narrows to: the reader is "mine", so
 * one list has one address whoever sends it.
 */
export function doulaNarrowingTo(doulaId: string, session: NarrowingSession): DoulaNarrowing {
	const isMine = canNarrowToMine(session) && doulaId !== '' && doulaId === session.staffId;
	return { isMine, doula: isMine ? '' : doulaId };
}

export function isNarrowed({ isMine, doula }: DoulaNarrowing): boolean {
	return isMine || doula !== '';
}

export function setDoulaNarrowing(query: URLSearchParams, { isMine, doula }: DoulaNarrowing): void {
	if (isMine) query.set('mine', 'true');
	if (doula) query.set('doula', doula);
}

/**
 * A list's address under a narrowing, with what is chosen on it.
 */
export function narrowedAddress(path: string, narrowing: DoulaNarrowing, chosen: Record<string, string | undefined> = {}): string {
	const query = new URLSearchParams();
	setDoulaNarrowing(query, narrowing);
	for (const [name, value] of Object.entries(chosen)) {
		if (value) query.set(name, value);
	}
	const text = query.toString();
	return text ? `${path}?${text}` : path;
}

/**
 * Whether a list says which Doula each row is for: where the Practice has a
 * choice of them, or a row is for someone other than its only one. `roster`
 * is absent until it lands.
 */
export function isDoulaNamed(
	session: NarrowingSession,
	roster: readonly LabeledValue[] | undefined,
	rows: readonly { doulaIds?: string[] }[]
): boolean {
	if (hasDoulaChoice(session)) return true;
	const onlyDoulaId = isDoula(session) ? session.staffId : (roster && (roster[0]?.value ?? ''));
	return onlyDoulaId !== undefined && rows.some(({ doulaIds = [] }) => doulaIds.some((id) => id !== onlyDoulaId));
}
