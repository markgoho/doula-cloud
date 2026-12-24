import { describe, expect, it } from 'vitest';
import {
	canReachPortal,
	clientSignInText,
	hasAcceptedPortalInvite,
	hasFailedDelivery,
	signInInvite,
	type PortalInviteSubject
} from './portalInvite.js';

describe('hasFailedDelivery', () => {
	it('is a live invite that bounced or was never sent', () => {
		expect(hasFailedDelivery({ portalInviteStatus: 'invited', portalInviteDelivery: 'bounced' })).toBe(true);
		expect(hasFailedDelivery({ portalInviteStatus: 'invited', portalInviteDelivery: 'dead_lettered' })).toBe(true);
	});

	it('is no other invite', () => {
		expect(hasFailedDelivery({})).toBe(false);
		expect(hasFailedDelivery({ portalInviteStatus: 'invited' })).toBe(false);
		expect(hasFailedDelivery({ portalInviteStatus: 'invited', portalInviteDelivery: 'complained', emailSuppressed: true })).toBe(false);
		expect(hasFailedDelivery({ portalInviteStatus: 'accepted', portalInviteDelivery: 'bounced' })).toBe(false);
	});
});

describe('hasAcceptedPortalInvite', () => {
	it('is true only for "accepted"', () => {
		expect(hasAcceptedPortalInvite({ portalInviteStatus: 'accepted' })).toBe(true);
		expect(hasAcceptedPortalInvite({ portalInviteStatus: 'invited' })).toBe(false);
		expect(hasAcceptedPortalInvite({})).toBe(false);
	});
});

describe('canReachPortal', () => {
	it('is true for an accepted login or an invitation that can still be accepted', () => {
		expect(canReachPortal({ portalInviteStatus: 'accepted' })).toBe(true);
		expect(canReachPortal({ portalInviteStatus: 'invited', portalInviteDelivery: 'pending' })).toBe(true);
		expect(canReachPortal({ portalInviteStatus: 'invited', portalInviteDelivery: 'complained' })).toBe(true);
	});

	it('is false for every invitation that cannot bring her to a Contract', () => {
		expect(canReachPortal({})).toBe(false);
		expect(canReachPortal({ portalInviteStatus: 'invited', portalInviteDelivery: 'bounced' })).toBe(false);
		expect(canReachPortal({ portalInviteStatus: 'invited', portalInviteDelivery: 'dead_lettered' })).toBe(false);
		for (const state of ['refused', 'expired', 'revoked', 'unlinked'] as const) {
			expect(canReachPortal({ portalInviteStatus: state })).toBe(false);
		}
	});
});

describe('clientSignInText', () => {
	it('says a Client with no invite is not invited and one who accepted is set up', () => {
		expect(clientSignInText({})).toBe('not invited');
		expect(clientSignInText({ portalInviteStatus: 'accepted' })).toBe('set up');
	});

	it('says a live invite is invited and not used yet, unless the send failed or was marked as spam', () => {
		expect(clientSignInText({ portalInviteStatus: 'invited', portalInviteDelivery: 'sent' })).toBe('invited, not used yet');
		expect(clientSignInText({ portalInviteStatus: 'invited' })).toBe('invited, not used yet');
		expect(clientSignInText({ portalInviteStatus: 'invited', portalInviteDelivery: 'bounced' })).toBe('invited, but the email did not arrive');
		expect(clientSignInText({ portalInviteStatus: 'invited', portalInviteDelivery: 'dead_lettered', emailSuppressed: true })).toBe('invited, but the email address is blocked');
		expect(clientSignInText({ portalInviteStatus: 'invited', portalInviteDelivery: 'complained' })).toBe('invited, and the email was marked as spam');
	});

	it('names each state an invite can end in', () => {
		expect(clientSignInText({ portalInviteStatus: 'refused' })).toBe('not set up, signs in through another record');
		expect(clientSignInText({ portalInviteStatus: 'expired' })).toBe('invite expired');
		expect(clientSignInText({ portalInviteStatus: 'revoked' })).toBe('invite withdrawn');
		expect(clientSignInText({ portalInviteStatus: 'unlinked' })).toBe('sign-in removed');
	});
});

describe('signInInvite', () => {
	const subject = { isErased: false, hasEmail: true };

	it.each<[string, PortalInviteSubject, string, string]>([
		['never invited', {}, 'neverInvited', 'new'],
		['invited, on its way', { portalInviteStatus: 'invited', portalInviteDelivery: 'pending' }, 'live', 'again'],
		['invited, marked as spam', { portalInviteStatus: 'invited', portalInviteDelivery: 'complained' }, 'live', 'again'],
		['invited, bounced', { portalInviteStatus: 'invited', portalInviteDelivery: 'bounced' }, 'lapsed', 'new'],
		['invited, never sent', { portalInviteStatus: 'invited', portalInviteDelivery: 'dead_lettered' }, 'lapsed', 'new'],
		['expired', { portalInviteStatus: 'expired' }, 'lapsed', 'new'],
		['withdrawn', { portalInviteStatus: 'revoked' }, 'lapsed', 'new'],
		['unlinked', { portalInviteStatus: 'unlinked' }, 'lapsed', 'new'],
		['refused', { portalInviteStatus: 'refused' }, 'otherRecord', 'again'],
		['signed in', { portalInviteStatus: 'accepted' }, 'signedIn', 'none']
	])('reads a Client %s', (_name, invite, state, offer) => {
		expect(signInInvite({ ...subject, ...invite })).toEqual({ state, offer });
	});

	it.each([undefined, 'invited', 'expired', 'revoked', 'refused', 'unlinked'] as const)(
		'offers nothing to a blocked address, whatever the invite (%s)',
		(portalInviteStatus) => {
			expect(signInInvite({ ...subject, portalInviteStatus, emailSuppressed: true })).toEqual({ state: 'blocked', offer: 'none' });
		}
	);

	it('says a signed-in Client is signed in, whatever became of the address', () => {
		expect(signInInvite({ ...subject, portalInviteStatus: 'accepted', emailSuppressed: true }).state).toBe('signedIn');
	});

	it('names an erasure before a missing address, and that before a block', () => {
		expect(signInInvite({ isErased: true, hasEmail: false, emailSuppressed: true })).toEqual({ state: 'erased', offer: 'none' });
		expect(signInInvite({ isErased: false, hasEmail: false, emailSuppressed: true })).toEqual({ state: 'noEmail', offer: 'none' });
	});
});
