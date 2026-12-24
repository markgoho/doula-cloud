import { answer, postAct, stepUpAnswer, type Outcome, type StepUpOutcome } from './act.ts';
import type { FormError } from './authRefusal.ts';
import type { FlagList, FlagView, ListedPractice, SegmentDeleted, SegmentList, SegmentView } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export type { FlagList, FlagRow, FlagView, ListedPractice, SegmentDeleted, SegmentList, SegmentRow, SegmentView } from './bff.generated.ts';

export const PRACTICE_ID_FIELD = 'practice-id';
export const SEGMENT_FIELD = 'segment';
export const SEGMENT_NAME_FIELD = 'segment-name';

const FIELD_OF = { practiceId: PRACTICE_ID_FIELD, segmentId: SEGMENT_FIELD, name: SEGMENT_NAME_FIELD };

type Fetch = typeof fetch;

export function countOf(n: number, noun: 'Practice' | 'Segment'): string {
	return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

/**
What a Flag lists by name, or `undefined` when it lists nothing.
*/
export function listedOn(practiceCount: number, segmentCount: number): string | undefined {
	const parts = [];
	if (practiceCount > 0) parts.push(countOf(practiceCount, 'Practice'));
	if (segmentCount > 0) parts.push(countOf(segmentCount, 'Segment'));
	return parts.length > 0 ? parts.join(' and ') : undefined;
}

export function flagState(flag: { onForEveryone: boolean; practiceCount: number; segmentCount: number }): string {
	if (flag.onForEveryone) return 'On for everyone';
	const listed = listedOn(flag.practiceCount, flag.segmentCount);
	return listed ? `Off, except for ${listed}` : 'Off';
}

export function issueLink(issue: number): { href: string; label: string } {
	return { href: `https://github.com/markgoho/doula-cloud/issues/${issue}`, label: `#${issue}` };
}

export function listedPracticeLabel(practice: ListedPractice): string {
	return practice.deleted ? `${practice.name} (deleted)` : practice.name;
}

export function requiredField(value: string, message: string, targetId: string): FormError[] {
	return value.trim() === '' ? [{ message, targetId }] : [];
}

export async function readFlags(fetcher: Fetch = fetch): Promise<Outcome<FlagList>> {
	const route = 'GET /api/flags';
	return answer(route, await fetcher(...routeRequest(route)));
}

export async function readFlag(flagKey: string, fetcher: Fetch = fetch): Promise<Outcome<FlagView>> {
	const route = 'GET /api/flags/{flagKey}';
	return answer(route, await fetcher(...routeRequest(route, { flagKey })));
}

export async function sendFlagEveryone(
	flagKey: string,
	isOn: boolean,
	key: string,
	fetcher: Fetch = fetch
): Promise<StepUpOutcome<FlagView>> {
	const route = 'POST /api/flags/{flagKey}/everyone';
	return stepUpAnswer(route, await postAct(routeRequest(route, { flagKey }), key, { on: isOn }, fetcher));
}

export async function sendFlagPractice(
	flagKey: string,
	practiceId: string,
	isOn: boolean,
	key: string,
	fetcher: Fetch = fetch
): Promise<StepUpOutcome<FlagView>> {
	const route = 'POST /api/flags/{flagKey}/practices';
	return stepUpAnswer(route, await postAct(routeRequest(route, { flagKey }), key, { practiceId, on: isOn }, fetcher), FIELD_OF);
}

export async function sendFlagSegment(
	flagKey: string,
	segmentId: string,
	isOn: boolean,
	key: string,
	fetcher: Fetch = fetch
): Promise<StepUpOutcome<FlagView>> {
	const route = 'POST /api/flags/{flagKey}/segments';
	return stepUpAnswer(route, await postAct(routeRequest(route, { flagKey }), key, { segmentId, on: isOn }, fetcher), FIELD_OF);
}

export async function readSegments(fetcher: Fetch = fetch): Promise<Outcome<SegmentList>> {
	const route = 'GET /api/segments';
	return answer(route, await fetcher(...routeRequest(route)));
}

export async function readSegment(segmentId: string, fetcher: Fetch = fetch): Promise<Outcome<SegmentView>> {
	const route = 'GET /api/segments/{segmentId}';
	return answer(route, await fetcher(...routeRequest(route, { segmentId })));
}

export async function sendSegment(name: string, key: string, fetcher: Fetch = fetch): Promise<StepUpOutcome<SegmentView>> {
	const route = 'POST /api/segments';
	return stepUpAnswer(route, await postAct(routeRequest(route), key, { name }, fetcher), FIELD_OF);
}

export async function sendSegmentName(
	segmentId: string,
	name: string,
	key: string,
	fetcher: Fetch = fetch
): Promise<StepUpOutcome<SegmentView>> {
	const route = 'POST /api/segments/{segmentId}/name';
	return stepUpAnswer(route, await postAct(routeRequest(route, { segmentId }), key, { name }, fetcher), FIELD_OF);
}

export async function sendSegmentPractice(
	segmentId: string,
	practiceId: string,
	isIn: boolean,
	key: string,
	fetcher: Fetch = fetch
): Promise<StepUpOutcome<SegmentView>> {
	const route = 'POST /api/segments/{segmentId}/practices';
	return stepUpAnswer(route, await postAct(routeRequest(route, { segmentId }), key, { practiceId, in: isIn }, fetcher), FIELD_OF);
}

export async function sendSegmentDeletion(
	segmentId: string,
	key: string,
	fetcher: Fetch = fetch
): Promise<StepUpOutcome<SegmentDeleted>> {
	const route = 'POST /api/segments/{segmentId}/deletion';
	return stepUpAnswer(route, await postAct(routeRequest(route, { segmentId }), key, {}, fetcher));
}
