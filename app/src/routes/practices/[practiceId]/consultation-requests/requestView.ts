/**
 * The words one Consultation Request is drawn with, wherever it is drawn: the
 * Overview's panel and the request's own page (#3604). Both read them here,
 * so the two cannot say a request differently.
 */
import type { RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
import { dismissalReasonLabel, type ConsultationRequestDetail, type ConsultationRequestItem } from '#lib/consultationRequest.js';
import { callHref, formatPhoneNumber } from '#lib/contactDetails.js';
import { formatActivityDay, formatInstantThisYear } from '#lib/dates.js';

/**
 * How near its deletion a waiting request turns orange: two weeks, time
 * enough to answer it.
 */
export const DELETION_NEAR_DAYS = 14;

const DAY_MS = 24 * 60 * 60 * 1000;

export function requestHeading(request: ConsultationRequestDetail): string {
	return request.name ?? request.clientName ?? 'Consultation request';
}

export function requestLine(request: ConsultationRequestDetail, timeZone: string, now: Date): string {
	const day = formatActivityDay(request.receivedAt, timeZone, now);
	return request.name ? `Consultation request, ${day}` : `Received ${day}`;
}

/**
 * The day a request arrived, standing alone as a list row's status: "Today",
 * "Tuesday", "Dec 13".
 */
export function receivedDay(receivedAt: string, timeZone: string, now: Date): string {
	const day = formatActivityDay(receivedAt, timeZone, now);
	return `${day.charAt(0).toUpperCase()}${day.slice(1)}`;
}

/**
 * A request's status in the list: the day it arrived, or, once a Staff
 * member has recorded a reply, who replied and the day.
 */
export function listStatus(request: Pick<ConsultationRequestItem, 'receivedAt' | 'repliedAt' | 'repliedByName'>, timeZone: string, now: Date): string {
	return request.repliedAt
		? `Replied by ${request.repliedByName}, ${formatActivityDay(request.repliedAt, timeZone, now)}`
		: receivedDay(request.receivedAt, timeZone, now);
}

export function requestBadge(
	request: ConsultationRequestDetail
): { label: string; variant: 'success' | 'neutral'; icon?: 'check' } | undefined {
	switch (request.state) {
		case 'waiting': {
			return request.repliedAt ? { label: 'Replied', variant: 'success', icon: 'check' } : undefined;
		}
		case 'added': {
			return { label: 'Added as a Client', variant: 'success', icon: 'check' };
		}
		case 'dismissed': {
			return { label: 'Dismissed', variant: 'neutral' };
		}
		case 'expired': {
			return { label: 'Deleted', variant: 'neutral' };
		}
		default: {
			return undefined;
		}
	}
}

/**
 * What the one press beside a waiting request says: it records a reply, or
 * takes a recorded one back.
 */
export function replyLabel(request: ConsultationRequestDetail): string {
	return request.repliedAt ? 'Undo reply' : 'Mark as replied';
}

/**
 * Who replied to a request and when, said once under the request's name.
 */
export function repliedFacts(request: ConsultationRequestDetail, timeZone: string, now: Date): RecordFact[] {
	if (request.state !== 'waiting' || !request.repliedAt) return [];
	return [
		{
			label: 'Replied',
			icon: 'check-circle',
			value: `Replied by ${request.repliedByName}, ${formatInstantThisYear(request.repliedAt, timeZone, now)}`
		}
	];
}

/**
 * The email and the phone, each pressed to write or to call: replying is
 * what a doula does first.
 */
export function contactFacts(request: ConsultationRequestDetail): RecordFact[] {
	const facts: RecordFact[] = [];
	if (request.email) {
		facts.push({ label: 'Email', icon: 'envelope-simple', value: request.email, href: `mailto:${request.email}` });
	}
	if (request.phone) {
		facts.push({ label: 'Phone', icon: 'phone-call', value: formatPhoneNumber(request.phone), href: callHref(request.phone) });
	}
	return facts;
}

/**
 * The day a waiting request is deleted if nobody acts on it: muted, and
 * orange in its last two weeks.
 */
export function keptLine(
	request: ConsultationRequestDetail,
	timeZone: string,
	now: Date
): { words: string; isNear: boolean } | undefined {
	if (request.state !== 'waiting' || !request.deleteOn) return undefined;
	return {
		words: `Kept until ${formatInstantThisYear(request.deleteOn, timeZone, now)}`,
		isNear: new Date(request.deleteOn).getTime() - now.getTime() <= DELETION_NEAR_DAYS * DAY_MS
	};
}

/**
 * Who decided a request, when, and what it became.
 */
export function decidedFacts(
	request: ConsultationRequestDetail,
	timeZone: string,
	now: Date,
	clientHref: (clientId: string) => string
): RecordFact[] {
	if (request.state === 'waiting' || !request.decidedAt) return [];
	const by = `${request.decidedByName}, ${formatInstantThisYear(request.decidedAt, timeZone, now)}`;
	switch (request.state) {
		case 'added': {
			return [
				...(request.clientId && request.clientName
					? [{ label: 'Client', avatar: { name: request.clientName }, value: request.clientName, href: clientHref(request.clientId) }]
					: []),
				{ label: 'Added', icon: 'user-check', value: `Added by ${by}` }
			];
		}
		case 'dismissed': {
			return [
				{ label: 'Dismissed', icon: 'eraser', value: `Dismissed by ${by}` },
				...(request.dismissalReason ? [{ label: 'Reason', icon: 'tag' as const, value: dismissalReasonLabel(request.dismissalReason) }] : [])
			];
		}
		default: {
			return [{ label: 'Deleted', icon: 'eraser', value: `Deleted by ${by}` }];
		}
	}
}

/**
 * What dismissing deletes, named from what the request holds.
 */
export function dismissWarning(request: ConsultationRequestDetail): string {
	const held = ['name', 'email', ...(request.phone ? ['phone'] : []), ...(request.message ? ['message'] : [])];
	const list = `${held.slice(0, -1).join(', ')} and ${held.at(-1)}`;
	return `The ${list} are deleted. This cannot be undone.`;
}
