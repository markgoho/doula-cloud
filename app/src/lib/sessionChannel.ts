/**
 * What one tab tells the others about the session they share (#4498). A
 * browser holds one session for Staff and portal alike (`__session`,
 * ADR-0026), so its end or its replacement in one tab is every tab's. The
 * message is one word and nothing about a person: `signedOut`, by the person's
 * own act; `ended`, found by a refused request; `started`, by someone who may be
 * another person.
 *
 * Any script on this origin can post here, so a tab does no more with a word
 * than forget and leave; `sessionTabs.ts` is where it is acted on.
 */
export type SessionNews = 'signedOut' | 'ended' | 'started';

const NAME = 'doulacloud-session';

const own: { channel?: BroadcastChannel } = {};

/*
 * One channel for the document: it hears every other one, and a second here
 * would hear this tab's own words.
 */
function channel(): BroadcastChannel | undefined {
	if (typeof BroadcastChannel === 'undefined') return undefined;
	own.channel ??= new BroadcastChannel(NAME);
	return own.channel;
}

function close(): void {
	own.channel?.close();
	own.channel = undefined;
}

export function tellOtherTabs(news: SessionNews): void {
	channel()?.postMessage(news);
}

/**
Calls `hear` with what another tab says, until the function it returns is
called. Closed while the page is in the back/forward cache, which an open
channel can keep a page out of.
*/
export function hearOtherTabs(hear: (news: unknown) => void): () => void {
	const listen = () => {
		channel()?.addEventListener('message', ({ data }: MessageEvent<unknown>) => hear(data));
	};
	const listenAgain = ({ persisted }: PageTransitionEvent) => {
		if (persisted) listen();
	};
	listen();
	addEventListener('pagehide', close);
	addEventListener('pageshow', listenAgain);
	return () => {
		removeEventListener('pagehide', close);
		removeEventListener('pageshow', listenAgain);
		close();
	};
}
