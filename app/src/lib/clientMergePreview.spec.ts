import { describe, expect, it, vi } from 'vitest';
import type { MergePreview } from './clientDetail.js';
import { loadMergePreview, movedWords } from './clientMergePreview.js';
import { jsonResponse } from './testResponse.js';

const preview: MergePreview = {
	keptClientId: 'a',
	joinedClientId: 'b',
	openRecordIsKept: true,
	facts: [
		{ key: 'givenName', value: 'Camille', from: 'kept' },
		{ key: 'familyName', value: '' },
		{ key: 'dateOfBirth', value: '1990-03-09', from: 'joined' },
		{ key: 'phone', value: '+15855550176', from: 'kept' },
		{ key: 'unknownKey', value: 'x' }
	],
	questions: [
		{ fieldId: 'f1', label: 'Pets', value: ['Dog', 'Cat'], from: 'joined' },
		{ fieldId: 'f2', label: 'Allergies', value: 'Nuts' },
		{ fieldId: 'f3', label: 'Doula chosen', value: true, from: 'kept' },
		{ fieldId: 'f6', label: 'Photos', value: false },
		{ fieldId: 'f4', label: 'Empty', value: '' },
		{ fieldId: 'f5', label: 'Number', value: 4 }
	],
	moves: { engagements: 1, engagementRequests: 0, consultationRequests: 0, portalAccounts: 2, revokedInvitations: 0, notes: 0, telehealthConsents: 0, writtenRecommendations: 0 },
	waitingInviteRevoked: false
};

describe('loadMergePreview', () => {
	it('reads what joining would do for the other record', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse(preview));

		expect(await loadMergePreview(fetcher, 'practice-1', 'a', 'b c')).toEqual(preview);
		expect(fetcher).toHaveBeenCalledWith('/api/practices/practice-1/clients/a/merge-preview?other=b+c');
	});

	it('throws the sentence it was refused with', async () => {
		const fetcher = vi.fn().mockResolvedValue(jsonResponse({ error: 'No.' }, 404));

		await expect(loadMergePreview(fetcher, 'practice-1', 'a', 'b')).rejects.toThrow('No.');
	});
});

describe('movedWords', () => {
	it('names what moves and leaves out what is zero', () => {
		expect(movedWords(preview.moves)).toBe('1 piece of care, 2 portal sign-ins');
		expect(movedWords({ engagements: 2, engagementRequests: 1, consultationRequests: 0, portalAccounts: 1, revokedInvitations: 0, notes: 0, telehealthConsents: 0, writtenRecommendations: 0 })).toBe(
			'2 pieces of care, 1 request, 1 portal sign-in'
		);
	});

	it('counts notes, so a join that moves only notes does not say nothing moves', () => {
		expect(movedWords({ engagements: 0, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 3, telehealthConsents: 0, writtenRecommendations: 0 })).toBe('3 notes');
		expect(movedWords({ engagements: 0, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 1, telehealthConsents: 2, writtenRecommendations: 1 })).toBe('1 note, telehealth consent, written recommendation');
	});

	it.each([
		[1, '1 consultation request'],
		[2, '2 consultation requests']
	])('names the consultation requests a join moves, singular and plural (%i)', (n, words) => {
		expect(movedWords({ engagements: 0, engagementRequests: 0, consultationRequests: n, portalAccounts: 0, revokedInvitations: 0, notes: 0, telehealthConsents: 0, writtenRecommendations: 0 })).toBe(words);
	});

	it.each([
		[1, '1 invitation to sign in withdrawn'],
		[2, '2 invitations to sign in withdrawn']
	])('names the invitations a join withdrew only when asked (%i)', (n, words) => {
		const moves = { engagements: 0, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: n, notes: 0, telehealthConsents: 0, writtenRecommendations: 0 };
		expect(movedWords(moves, { isNamingWithdrawn: true })).toBe(words);
		expect(movedWords(moves)).toBe('None');
	});

	it('says none when nothing moves', () => {
		expect(movedWords({ engagements: 0, engagementRequests: 0, consultationRequests: 0, portalAccounts: 0, revokedInvitations: 0, notes: 0, telehealthConsents: 0, writtenRecommendations: 0 })).toBe('None');
	});
});
