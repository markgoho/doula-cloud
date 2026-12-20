/**
 * A Practice's request link (#3174, ADR-0070): the page at
 * `doula.cloud/p/<slug>/request` a Practice puts on her own website.
 * Off until an Owner turns it on. See api/internal/requestlink.
 */
import type { Fetcher } from './fetcher.js';

import { apiErrorMessage } from './apiErrorMessage.js';
import type { RequestlinkResponse, RequestlinkState } from './bff.generated.js';
import { readRoute, routeRequest } from './bffRoute.js';

/**
`off` is a link that is off, and also a Practice in its deletion window.
The other three are the page's own state: only a probe that fetched the
page says `live`.
*/
export type RequestLinkState = RequestlinkState;

export type RequestLink = RequestlinkResponse;

const ROUTE = 'GET /api/practices/{practiceId}/request-link' as const;
const SAVE = 'PUT /api/practices/{practiceId}/request-link' as const;

export async function loadRequestLink(fetcher: Fetcher, practiceId: string): Promise<RequestLink> {
	const response = await fetcher(...routeRequest(ROUTE, { practiceId }));
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(ROUTE, response);
}

/**
Turns the link on or off. A PUT: the body is the whole answer, so sending
it twice changes nothing.
*/
export async function setRequestLink(
	fetcher: Fetcher,
	practiceId: string,
	isEnabled: boolean
): Promise<RequestLink> {
	const response = await fetcher(
		...routeRequest(SAVE, { practiceId }, {
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ enabled: isEnabled })
		})
	);
	if (!response.ok) {
		throw new Error(await apiErrorMessage(response));
	}
	return readRoute(SAVE, response);
}

/**
A Practice for testing has no page to wait for (#3401): while its link is
on, it reads as unpublished, never as live, pending or failed.
*/
export function shownState(read: RequestLink): RequestLinkState | 'unpublished' {
	return read.forTesting && read.state !== 'off' ? 'unpublished' : read.state;
}

/**
What the Settings index says beside the setting.
*/
export function requestLinkValue(link: RequestLink): { text: string; href?: string } {
	switch (shownState(link)) {
		case 'off': {
			return { text: 'Off' };
		}
		case 'unpublished': {
			return { text: 'On, not published' };
		}
		case 'live': {
			return { text: link.linkUrl, href: link.linkUrl };
		}
		case 'failed': {
			return { text: 'On, but your page could not be loaded' };
		}
		default: {
			return { text: 'On, being published' };
		}
	}
}
