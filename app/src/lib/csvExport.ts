import type { BffRoutes } from './bff.generated.js';
import { routeRequest } from './bffRoute.js';
import { isRoleRefusal } from './errorPage.js';
import type { Fetcher } from './fetcher.js';
import { connectionOr, refusalError, tryAgainIn } from './formErrors.js';
import { sentPeriodWords } from './sentPeriod.js';
import { severalOf } from './severalOf.js';

type CsvExportRoute = Extract<keyof BffRoutes, `POST /api/practices/{practiceId}/${string}/export`>;

/**
 * What differs between lists: the words a person reads, the route under the
 * Practice that answers the POST, the response header that carries the row
 * count and the file name when the server gave none.
 */
export interface CsvExportKind {
	plural: string;
	singular: string;
	route: CsvExportRoute;
	countHeader: string;
	fallbackName: string;
}

export type CsvExportResult = { blob: Blob; filename: string; count: number } | { refusal: string };

export function exportFailedWords(plural: string): string {
	return `Your ${plural} didn't download. Nothing you saved is lost.`;
}

function tooManyDownloads(plural: string, retryAfter: string | null): string {
	return `You have downloaded ${plural} too many times this hour. ${tryAgainIn(retryAfter)}`;
}

/**
 * What a finished download says, in place: the server's file name and how
 * many rows are in it.
 */
export function downloadedWordsOf(kind: CsvExportKind, filename: string, count: number): string {
	return `Downloaded ${filename}, ${count} ${count === 1 ? kind.singular : kind.plural}.`;
}

/**
 * The file name the server gave, from `Content-Disposition`.
 */
export function exportFilename(disposition: string | null | undefined, fallback: string): string {
	return /filename="([^"]+)"/.exec(disposition ?? '')?.[1] ?? fallback;
}

/**
 * Asks for a list as a CSV. A refusal, and a connection that is not there,
 * come back as the words a person reads, never a status code: money is not
 * offline (ADR-0059).
 */
export async function requestCsvExport(
	fetcher: Fetcher,
	practiceId: string,
	kind: CsvExportKind,
	body: Record<string, unknown>
): Promise<CsvExportResult> {
	try {
		const response = await fetcher(
			...routeRequest(kind.route, { practiceId }, {
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			})
		);
		if (response.status === 429) return { refusal: tooManyDownloads(kind.plural, response.headers.get('Retry-After')) };
		if (!response.ok) {
			const isRole = isRoleRefusal(await refusalError(response));
			return { refusal: isRole ? `Your role can't download ${kind.plural}.` : exportFailedWords(kind.plural) };
		}
		return {
			blob: await response.blob(),
			filename: exportFilename(response.headers.get('Content-Disposition'), kind.fallbackName),
			count: Number(response.headers.get(kind.countHeader))
		};
	} catch (error) {
		return { refusal: connectionOr(error, exportFailedWords(kind.plural)) };
	}
}

/**
 * Hands the file to the browser as a download.
 */
export function saveFile(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.append(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
}

/**
 * Whose rows a download held, from the Doula ids in its Activity diff.
 */
export function doulasPhrase(doulaIds: string): string {
	const count = severalOf(doulaIds).length;
	return count === 1 ? "one Doula's" : `${count} Doulas'`;
}

/**
 * Whose rows a download held and the days they were sent or paid on, from its
 * Activity diff, in the words its feed line says them.
 */
export function exportedNarrowingWords({ mine, doulaId, sentFrom, sentTo, paidFrom, paidTo }: Record<string, unknown>): string[] {
	const words: string[] = [];
	if (mine === true) words.push("the downloader's own");
	if (typeof doulaId === 'string') words.push(doulasPhrase(doulaId));
	if (typeof sentFrom === 'string' && typeof sentTo === 'string') words.push(`sent ${sentPeriodWords({ from: sentFrom, to: sentTo })}`);
	if (typeof paidFrom === 'string' && typeof paidTo === 'string') words.push(`paid ${sentPeriodWords({ from: paidFrom, to: paidTo })}`);
	return words;
}
