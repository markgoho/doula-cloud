import { describe, expect, it, vi } from 'vitest';
import { jsonResponse } from './testResponse.js';
import { careTitle, firstNameOf, inviteToCare, isOpenWhenShared, loadSharedWith, shareMessages, stopSharing } from './sharedCare.js';

const access = { id: 'support-1', name: 'Alex Rivera', seesMessages: true };

describe('isOpenWhenShared', () => {
	it.each(['', '/', '/birth-plan', '/account', '/sign-in-address', '/sign-in-address/change', '/messages'])('opens %j', (rest) => {
		expect(isOpenWhenShared(rest, access)).toBe(true);
	});

	it.each(['/contract', '/invoices', '/invoices/invoice-1', '/notifications', '/share-care', '/a-page-added-tomorrow'])('keeps %s closed', (rest) => {
		expect(isOpenWhenShared(rest, access)).toBe(false);
	});

	it('closes messages when they are not shared', () => {
		expect(isOpenWhenShared('/messages', { ...access, seesMessages: false })).toBe(false);
	});
});

describe('careTitle', () => {
	it('names whose care it is only for a person it is shared with', () => {
		expect(careTitle({ clientName: 'Tasha Bell' })).toBe('Your care');
		expect(careTitle({ clientName: 'Tasha Bell', supportAccess: access })).toBe("Tasha's care");
		expect(careTitle({})).toBe('Your care');
	});

	it('takes the first of the names', () => {
		expect(firstNameOf(' Anne-Marie Ochieng ')).toBe('Anne-Marie');
	});
});

describe('the four requests', () => {
	const refusing = vi.fn(() => Promise.resolve(jsonResponse({ code: 'PERMISSION_DENIED', message: 'Not yours' }, 403)));

	it.each([
		['the read', () => loadSharedWith(refusing, 'e1')],
		['the invite', () => inviteToCare(refusing, 'e1', { name: 'Alex', email: 'a@example.test', seesMessages: false })],
		['the change', () => shareMessages(refusing, 'e1', true)],
		['the removal', () => stopSharing(refusing, 'e1')]
	])('%s throws the refusal in the words of the BFF', async (_name, send) => {
		await expect(send()).rejects.toThrow('Not yours');
	});
});
