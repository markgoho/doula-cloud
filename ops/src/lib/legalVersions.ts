import { postAct, refusal, stepUpRefusal, type Outcome, type StepUpOutcome } from './act.ts';

export type LegalVersion = {
	document: string;
	documentName: string;
	version: string;
	change: string;
	material: boolean;
	publishedAt: string | null;
};

export type LegalVersionCheck = LegalVersion & { owners: number };

export type LegalPublication = {
	document: string;
	documentName: string;
	version: string;
	material: boolean;
	publishedAt: string;
	queued: number;
};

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
	coming.sort((a, b) => compareText(a.version, b.version) || compareText(a.document, b.document));
	earlier.sort((a, b) => compareText(b.version, a.version) || compareText(a.document, b.document));
	return { inEffect, coming, earlier };
}

export function owners(isMaterial: boolean, count: number): string {
	if (!isMaterial) return 'None. A version that is not material emails no one.';
	return `${count} ${count === 1 ? 'Owner' : 'Owners'}`;
}

export async function readLegalVersions(fetcher: Fetch = fetch): Promise<Outcome<LegalVersion[]>> {
	const response = await fetcher('/api/legal-versions', { credentials: 'include' });
	if (response.ok) {
		const list: { items: LegalVersion[] } = await response.json();
		return { kind: 'ok', value: list.items };
	}
	return refusal(response);
}

function versionPath(document: string, version: string): string {
	return `/api/legal-versions/${encodeURIComponent(document)}/${encodeURIComponent(version)}`;
}

export async function readLegalVersionCheck(
	document: string,
	version: string,
	fetcher: Fetch = fetch
): Promise<Outcome<LegalVersionCheck>> {
	const response = await fetcher(versionPath(document, version), { credentials: 'include' });
	if (response.ok) return { kind: 'ok', value: await response.json() };
	return refusal(response);
}

export async function sendLegalPublication(
	document: string,
	version: string,
	key: string,
	fetcher: Fetch = fetch
): Promise<StepUpOutcome<LegalPublication>> {
	const response = await postAct(`${versionPath(document, version)}/publications`, key, {}, fetcher);
	if (response.ok) return { kind: 'ok', value: await response.json() };
	return stepUpRefusal(response);
}
