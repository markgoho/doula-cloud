import { describe, expect, it } from 'vitest';
import {
	canReachPortal,
	clientSignInText,
	hasAcceptedPortalInvite,
	isBlockedInvite,
	portalInviteStatusText,
	signInInvite,
	type PortalAccessState,
	type PortalInviteSubject
} from './portalInvite.js';

describe('portalInviteStatusText', () => {
	it('reads an absent status as "Never invited"', () => {
		expect(portalInviteStatusText({})).toBe('Never invited');
	});

	it('reads a live invitation by its delivery', () => {
		expect(portalInviteStatusText({ portalInviteStatus: 'invited', portalInviteDelivery: 'pending' })).toBe(
			'Invite pending'
		);
		expect(portalInviteStatusText({ portalInviteStatus: 'invited', portalInviteDelivery: 'sent' })).toBe(
			'Invite sent'
		);
		expect(portalInviteStatusText({ portalInviteStatus: 'invited', portalInviteDelivery: 'skipped' })).toBe(
			'Not sent — already accepted'
		);
	});

	it('reads a live invitation with nothing queued as sent', () => {
		expect(portalInviteStatusText({ portalInviteStatus: 'invited' })).toBe('Invite sent');
	});

	it('reads every other state through the label map', () => {
		expect(portalInviteStatusText({ portalInviteStatus: 'accepted' })).toBe('Accepted');
		expect(portalInviteStatusText({ portalInviteStatus: 'expired' })).toBe('Invite expired — needs re-invite');
		expect(portalInviteStatusText({ portalInviteStatus: 'revoked' })).toBe('Invite withdrawn — needs re-invite');
		expect(portalInviteStatusText({ portalInviteStatus: 'unlinked' })).toBe('Portal access removed');
	});

	it('never reads the last delivery once the invitation is no longer live', () => {
		// The bug 00168 closed: an expired or withdrawn invite fell through
		// to the outbox's "sent".
		expect(portalInviteStatusText({ portalInviteStatus: 'expired', portalInviteDelivery: 'sent' })).toBe(
			'Invite expired — needs re-invite'
		);
	});

	it('falls back to "Never invited" for an unrecognized status', () => {
		expect(portalInviteStatusText({ portalInviteStatus: 'made-up' as PortalAccessState })).toBe('Never invited');
	});

	it('reads the blocked words once a bounced/dead-lettered delivery is suppressed', () => {
		expect(
			portalInviteStatusText({ portalInviteStatus: 'invited', portalInviteDelivery: 'bounced', emailSuppressed: true })
		).toBe('Bounced — unblock the address to invite again');
		expect(
			portalInviteStatusText({
				portalInviteStatus: 'invited',
				portalInviteDelivery: 'dead_lettered',
				emailSuppressed: true
			})
		).toBe('Not sent — unblock the address to invite again');
	});

	it('reads the ordinary words for bounced/dead-lettered while not suppressed', () => {
		expect(
			portalInviteStatusText({ portalInviteStatus: 'invited', portalInviteDelivery: 'bounced', emailSuppressed: false })
		).toBe('Bounced — needs re-invite');
	});
});

describe('isBlockedInvite', () => {
	it('is false with no status at all', () => {
		expect(isBlockedInvite({ emailSuppressed: true })).toBe(false);
	});

	it('is false when suppressed but the delivery is not one of the blocked pair', () => {
		expect(isBlockedInvite({ portalInviteStatus: 'invited', portalInviteDelivery: 'pending', emailSuppressed: true })).toBe(
			false
		);
	});

	it('is false when the delivery is blocked-shaped but not suppressed', () => {
		expect(isBlockedInvite({ portalInviteStatus: 'invited', portalInviteDelivery: 'bounced', emailSuppressed: false })).toBe(
			false
		);
	});

	it('is true for bounced/dead_lettered while suppressed', () => {
		expect(isBlockedInvite({ portalInviteStatus: 'invited', portalInviteDelivery: 'bounced', emailSuppressed: true })).toBe(
			true
		);
		expect(
			isBlockedInvite({ portalInviteStatus: 'invited', portalInviteDelivery: 'dead_lettered', emailSuppressed: true })
		).toBe(true);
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

describe('a refused invite (#2522)', () => {
	it('reads its own status, never "Invite pending"', () => {
		expect(portalInviteStatusText({ portalInviteStatus: 'refused' })).toBe(
			'Invite refused: signs in through another record'
		);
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
