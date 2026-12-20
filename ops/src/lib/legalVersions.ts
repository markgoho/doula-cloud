import { answer, postAct, stepUpAnswer, type Outcome, type StepUpOutcome } from './act.ts';
import type { LegalPublication, LegalVersion, LegalVersionCheck } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export type { LegalPublication, LegalVersion, LegalVersionCheck } from './bff.generated.ts';

export type LegalVersionGroups = {
	inEffect: LegalVersion[];
	coming: LegalVersion[];
	earlier: LegalVersion[];
};

type Fetch = typeof fetch;

function compareText(a: string, b: string): number {
	if (a === b) return 0;
	return a < b ? -1 : 1;
}

// today is the UTC day as YYYY-MM-DD, the day a version starts on: one whose date is today is in effect.
export function groupLegalVersions(versions: LegalVersion[], today: string): LegalVersionGroups {
	const inEffect: LegalVersion[] = [];
	const coming: LegalVersion[] = [];
	const earlier: LegalVersion[] = [];
	const documents = new Map<string, LegalVersion[]>();
	for (const version of versions) {
		const history = documents.get(version.document);
		if (history) history.push(version);
		else documents.set(version.document, [version]);
	}
	for (const history of documents.values()) {
		const newestFirst = history.toSorted((a, b) => compareText(b.version, a.version));
		const current = newestFirst.find((version) => version.version <= today);
		if (current) inEffect.push(current);
		coming.push(...newestFirst.filter((version) => version.version > today));
		earlier.push(...newestFirst.filter((version) => current !== undefined && version.version < current.version));
	}
	coming.sort((a, b) => compareText(a.version, b.version));
	earlier.sort((a, b) => compareText(b.version, a.version));
	return { inEffect, coming, earlier };
}

export function owners(isMaterial: boolean, count: number): string {
	if (!isMaterial) return 'None. A version that is not material emails no one.';
	return `${count} ${count === 1 ? 'Owner' : 'Owners'}`;
}

export async function readLegalVersions(fetcher: Fetch = fetch): Promise<Outcome<LegalVersion[]>> {
	const route = 'GET /api/legal-versions';
	const list = await answer(route, await fetcher(...routeRequest(route)));
	return list.kind === 'ok' ? { kind: 'ok', value: list.value.items } : list;
}

export async function readLegalVersionCheck(
	document: string,
	version: string,
	fetcher: Fetch = fetch
): Promise<Outcome<LegalVersionCheck>> {
	const route = 'GET /api/legal-versions/{document}/{version}';
	return answer(route, await fetcher(...routeRequest(route, { document, version })));
}

export async function sendLegalPublication(
	document: string,
	version: string,
	key: string,
	fetcher: Fetch = fetch
): Promise<StepUpOutcome<LegalPublication>> {
	const route = 'POST /api/legal-versions/{document}/{version}/publications';
	return stepUpAnswer(route, await postAct(routeRequest(route, { document, version }), key, {}, fetcher));
}
