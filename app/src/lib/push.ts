/**
 * Shape of the content-free push payload the Go BFF sends -- per #56's
 * no-PHI-to-non-BAA-vendor rule, this never carries a name or content,
 * only enough to route a notification tap. PracticeID is present only for
 * a Staff recipient (the Practice-scoped thread route). No kind means a
 * Message; 'unknown' is any kind this build does not know.
 */
export type PushPayload = {
	engagementId: string;
	practiceId?: string;
	kind?: 'contract' | 'unknown';
};

export function asPushPayload(data: unknown): PushPayload | undefined {
	if (typeof data !== 'object' || data === null) return undefined;
	const { engagementId, practiceId, kind } = data as Record<string, unknown>;
	if (typeof engagementId !== 'string' || engagementId === '') return undefined;
	if (practiceId !== undefined && (typeof practiceId !== 'string' || practiceId === '')) return undefined;
	const payload: PushPayload = practiceId ? { engagementId, practiceId } : { engagementId };
	if (kind !== undefined) payload.kind = kind === 'contract' ? 'contract' : 'unknown';
	return payload;
}

/**
 * Parses a push event's JSON payload, rejecting anything that isn't a
 * well-formed PushPayload rather than letting a malformed or unexpected
 * payload propagate into notificationFor/threadURLFor.
 */
export function parsePushPayload(raw: string): PushPayload | undefined {
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return undefined;
	}
	return asPushPayload(data);
}

const NOTIFICATION_COPY = {
	message: { title: 'New message', body: 'You have a new message.' },
	contract: { title: 'Contract', body: 'Ready for your signature' },
	unknown: { title: 'DoulaCloud', body: 'Open to see what is new' }
};

/**
 * Builds the system notification to show for payload. Content-free per
 * #56: the tap itself is what fetches the real content.
 */
export function notificationFor(payload: PushPayload): { title: string; options: NotificationOptions } {
	const { title, body } = NOTIFICATION_COPY[payload.kind ?? 'message'];
	return { title, options: { body, data: payload } };
}

/**
Resolves the URL a notification tap should open.
*/
export function notificationURLFor(payload: PushPayload): string {
	if (payload.practiceId) return `/practices/${payload.practiceId}/engagements/${payload.engagementId}`;
	const engagementURL = `/portal/engagements/${payload.engagementId}`;
	return payload.kind === 'contract' ? `${engagementURL}/contract` : engagementURL;
}

/**
 * The postMessage type the service worker sends to every open window
 * client on a push -- distinct from a browser-shown Notification. The
 * service worker itself has no Identity Platform ID token, so it can
 * never call the BFF directly (per ADR-0002, only the page can do an
 * authenticated fetch); this message is how it wakes an *already-open*
 * page to refetch. A closed/backgrounded app instead relies on the
 * Notification's tap (notificationURLFor) to open/focus a page, which then
 * fetches on its own mount -- the same "push wakes the client, which
 * fetches the real content" outcome, reached through whichever of the two
 * paths applies.
 */
export const PUSH_MESSAGE_TYPE = 'doula-cloud/push-message';

export type PushMessage = { type: typeof PUSH_MESSAGE_TYPE; payload: PushPayload };

/**
Builds the message the service worker posts to open window clients.
*/
export function pushMessageFor(payload: PushPayload): PushMessage {
	return { type: PUSH_MESSAGE_TYPE, payload };
}

/**
 * Narrows an incoming `message` event's data to a PushMessage carrying
 * engagementId, or undefined if it isn't one -- used by a page to tell a
 * same-origin `message` event apart from this one before deciding to
 * refetch.
 */
export function asPushMessage(data: unknown): PushMessage | undefined {
	if (typeof data !== 'object' || data === null) return undefined;
	const { type, payload } = data as Record<string, unknown>;
	if (type !== PUSH_MESSAGE_TYPE) return undefined;
	const parsed = asPushPayload(payload);
	return parsed && { type: PUSH_MESSAGE_TYPE, payload: parsed };
}
