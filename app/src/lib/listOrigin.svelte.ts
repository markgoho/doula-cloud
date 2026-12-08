import { afterNavigate } from '$app/navigation';
import { recordOrigin } from './recordOrigin.svelte.js';

/*
 * The list an Engagement was opened from (#2864), for the top bar to mark
 * current (#2755). The Schedule, the Invoices list, On call and Contracts each
 * link their rows to an Engagement; the page reads where the reader came from.
 */
export type OriginList = 'schedule' | 'invoices' | 'on-call' | 'contracts';

/**
 * The list `from` is, or nothing when it is none of them. `paths` holds each
 * list's own path for this Practice.
 */
export function originFrom(from: URL | undefined, paths: Partial<Record<OriginList, string>>): OriginList | undefined {
	if (!from) return undefined;
	return (Object.keys(paths) as OriginList[]).find((key) => paths[key] === from.pathname);
}

/**
 * Tells the top bar which list the page was opened from. Called while the
 * route's own navigation runs, before any read has landed, so the loading
 * frame and the page it becomes name the same list.
 */
export function trackRecordOrigin(paths: () => Partial<Record<OriginList, string>>, here: () => string): void {
	afterNavigate(({ from }) => {
		const arrivedFrom: URL | null | undefined = from?.url;
		const found = originFrom(arrivedFrom ?? undefined, paths());
		if (found) {
			recordOrigin.list = found;
		} else if (arrivedFrom?.pathname !== here()) {
			recordOrigin.list = undefined;
		}
	});
}
