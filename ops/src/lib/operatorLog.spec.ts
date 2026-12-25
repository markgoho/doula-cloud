import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { StepUpRefusalReason } from './bff.generated.ts';
import { ACTION_LABELS, logDetail, readOperatorLog, subjectFact, type LogRow } from './operatorLog.ts';

const byText = (a: string, b: string) => a.localeCompare(b);

const migrations = fileURLToPath(new URL('../../../api/db/migrations/', import.meta.url));

/**
The actions operator_acts' CHECK admits after the newest migration's Up
section that redefines it.
*/
function checkedActions(): string[] {
	let actions: string[] = [];
	const files = readdirSync(migrations)
		.filter((name) => name.endsWith('.sql'))
		.toSorted(byText);
	for (const file of files) {
		const up = String(readFileSync(path.join(migrations, file), 'utf8').split('-- +goose Down', 1)[0]);
		for (const match of up.matchAll(/CHECK \(action IN \(([^)]*)\)\)/g)) {
			actions = String(match[1])
				.split(',').map((quoted) => quoted.trim().replaceAll("'", ''));
		}
	}
	return actions;
}

type Act<A extends LogRow['action']> = Extract<LogRow, { action: A }>;

function row<A extends LogRow['action']>(action: A, details: Act<A>['details']): Act<A> {
	return { id: 'a-1', at: '2026-11-02T14:05:00Z', operator: 'Mark Goho', throughConnector: false, action, details } as Act<A>;
}

describe('ACTION_LABELS', () => {
	it('says every action operator_acts can hold in words, and no other', () => {
		const actions = checkedActions();

		expect(actions).toContain('sign_in');
		expect(Object.keys(ACTION_LABELS).toSorted(byText)).toEqual(actions.toSorted(byText));
	});
});

const said = (reason: StepUpRefusalReason) => logDetail(row('step_up_refused', { reason }));

describe('logDetail', () => {
	it('says why a code check was refused', () => {
		expect(said('stale_sign_in')).toBe('The sign-in was more than 5 minutes old');
		expect(said('no_sign_in')).toBe('No sign-in came with the code');
		expect(said('not_verified')).toBe('The sign-in could not be verified');
		expect(said('other_operator')).toBe("The sign-in was another operator's");
		expect(said('no_authenticator_code')).toBe('The sign-in had no authenticator-app code');
	});

	it('says when a connector key stops working, and nothing more once it is off', () => {
		expect(logDetail(row('connector_key_made', { requestKey: 'k', expiresAt: '2027-03-24T14:05:00Z' }))).toBe('Stops working on March 24, 2027');
		expect(logDetail(row('connector_key_turned_off', { requestKey: 'k' }))).toBeUndefined();
	});

	it('names the mark a question was given or lost, and nothing more once it is deleted', () => {
		expect(logDetail(row('question_marked', { requestKey: 'k', mark: 'fix_this' }))).toBe('Fix this');
		expect(logDetail(row('question_unmarked', { requestKey: 'k', mark: 'write_about_this' }))).toBe('Write about this');
		expect(logDetail(row('question_deleted', { requestKey: 'k' }))).toBeUndefined();
	});

	it('names the Owner who asked for a refund and the day she asked', () => {
		const refund = row('refund', {
			requestKey: 'k',
			requestedByStaffId: 's-1',
			requestedOn: '2026-10-30',
			credits: 2,
			amountCents: 5000,
			taxCents: 400,
			requestedBy: { id: 's-1', name: 'Renata Alvarez' }
		});

		expect(logDetail(refund)).toBe('2 Credits, $50.00 back, $4.00 of it tax. Asked for by Renata Alvarez on October 30, 2026');
	});

	it('still says who asked for a refund once that Owner is no longer on file', () => {
		const refund = row('refund', {
			requestKey: 'k',
			requestedByStaffId: 's-1',
			requestedOn: '2026-10-30',
			credits: 1,
			amountCents: 2500,
			taxCents: 0,
			requestedBy: { id: 's-1' }
		});

		expect(logDetail(refund)).toBe(
			'1 Credit, $25.00 back, $0.00 of it tax. Asked for by a Staff member no longer on file (s-1) on October 30, 2026'
		);
	});

	it('says what a founding grant gave', () => {
		expect(logDetail(row('founding_grant', { staffCount: 3, credits: 30, requestKey: 'k' }))).toBe('30 Credits for 3 Staff');
	});

	it('still says what a row stored before a field existed gave, with that field at its zero', () => {
		expect(logDetail(row('founding_grant', { staffCount: 0, credits: 30, requestKey: '' }))).toBe('30 Credits for 0 Staff');
	});

	it('says which address was added to the signup allowlist', () => {
		expect(logDetail(row('signup_address_added', { address: 'ana@example.com', forTesting: false, requestKey: 'k' }))).toBe(
			'ana@example.com'
		);
	});

	it('says when an address was added for a test Practice', () => {
		expect(logDetail(row('signup_address_added', { address: 'proof@example.com', forTesting: true, requestKey: 'k' }))).toBe(
			'proof@example.com, for a test Practice'
		);
	});

	it('says which version was published, and whether it was material', () => {
		const details = { document: 'privacy', version: '2027-01-01', material: true, requestKey: 'k' } as const;
		expect(logDetail(row('legal_version_published', details))).toBe('The Privacy Policy that takes effect January 1, 2027, material');
		expect(logDetail(row('legal_version_published', { ...details, document: 'terms', material: false }))).toBe(
			'The Terms of Service that take effect January 1, 2027, not material'
		);
	});

	it('says which list showed Owners’ contacts, and for how many Practices', () => {
		expect(logDetail(row('owner_contact_read', { list: 'practices', practiceIds: ['p-1', 'p-2'] }))).toBe(
			'The Practices list, 2 Practices'
		);
		expect(logDetail(row('owner_contact_read', { list: 'deleted', practiceIds: ['p-1'] }))).toBe(
			'The Deleted Practices list, 1 Practice'
		);
	});

	it('says which sign-in email a Staff lookup asked for, and how many it showed', () => {
		expect(logDetail(row('staff_lookup', { email: 'priya@example.com', staffIds: ['s-1'] }))).toBe('priya@example.com, 1 Staff member');
	});

	it('says the day a started deletion takes effect', () => {
		expect(logDetail(row('practice_deletion_requested', { finalizeAt: '2027-01-12T15:00:00Z', requestKey: 'k' }))).toBe(
			'Deletes on January 12, 2027 unless an Owner restores it'
		);
	});

	it('says which line was entered, of what kind, and for which month', () => {
		const details = { vendor: 'Example Mail', month: '2026-10', amountCents: 123_450, requestKey: 'k' } as const;
		expect(logDetail(row('cost_line_recorded', { ...details, kind: 'platform' }))).toBe(
			'Example Mail, Platform, $1,234.50 for October 2026'
		);
		expect(logDetail(row('cost_line_recorded', { ...details, kind: 'overhead' }))).toBe(
			'Example Mail, Overhead, $1,234.50 for October 2026'
		);
	});

	it('says which outbox a failed row was queued in again', () => {
		const details = { requestKey: 'k', outbox: 'low_credit_outbox', rowId: 'r-1', attempts: 5 };
		expect(logDetail(row('outbox_row_requeued', details))).toBe('Low credit');
	});

	it('says which change of consent Stedi was told of', () => {
		expect(logDetail(row('clearinghouse_notice_sent', { requestKey: 'k', noticeId: 'n-1', change: 'withdrawn' }))).toBe(
			'Signing consent withdrawn'
		);
	});

	it('says which Flag changed, for whom, and from what to what', () => {
		const flag = { flag: 'example', requestKey: 'k' };
		expect(logDetail(row('flag_everyone_changed', { ...flag, on: true }))).toBe('example, from off to on for everyone');
		expect(logDetail(row('flag_everyone_changed', { ...flag, on: false }))).toBe('example, from on to off for everyone');
		expect(logDetail(row('flag_practice_changed', { ...flag, on: true }))).toBe('example, Practice added');
		expect(logDetail(row('flag_practice_changed', { ...flag, on: false }))).toBe('example, Practice removed');
		const segment = { ...flag, segmentId: 's-1', segmentName: 'Founding' };
		expect(logDetail(row('flag_segment_changed', { ...segment, on: true }))).toBe('example, Founding added');
		expect(logDetail(row('flag_segment_changed', { ...segment, on: false }))).toBe('example, Founding removed');
	});

	it('says what became of a Segment', () => {
		const segment = { segmentId: 's-1', requestKey: 'k' };
		expect(logDetail(row('segment_created', { ...segment, name: 'Founding' }))).toBe('Founding');
		expect(logDetail(row('segment_renamed', { ...segment, before: 'Founding', name: 'First ten' }))).toBe('From Founding to First ten');
		expect(logDetail(row('segment_practice_changed', { ...segment, segmentName: 'Founding', in: true }))).toBe('Founding, Practice added');
		expect(logDetail(row('segment_practice_changed', { ...segment, segmentName: 'Founding', in: false }))).toBe(
			'Founding, Practice removed'
		);
		expect(logDetail(row('segment_deleted', { ...segment, name: 'Founding', practiceIds: ['p-1'] }))).toBe('Founding, 1 Practice in it');
	});

	it('has nothing more to say about a sign-in', () => {
		expect(logDetail(row('sign_in', {}))).toBeUndefined();
		expect(logDetail(row('sign_in', { passkey: 'Apple Passwords' }))).toBe('With a passkey from Apple Passwords');
		expect(logDetail(row('sign_in', { passkey: 'Passkey' }))).toBe('With a passkey');
		expect(logDetail(row('passkey_added', { requestKey: 'k', name: 'Apple Passwords' }))).toBe('Apple Passwords');
	});
});

describe('subjectFact', () => {
	it('names a Practice, and says when its Deletion finalized', () => {
		expect(subjectFact({ kind: 'practice', id: 'p-1', name: 'Rooted Birth Collective', deleted: false })).toEqual({
			label: 'Practice',
			value: 'Rooted Birth Collective'
		});
		expect(subjectFact({ kind: 'practice', id: 'p-2', name: 'Gone Births', deleted: true })).toEqual({
			label: 'Practice',
			value: 'Gone Births (deleted)'
		});
	});

	it('names a Staff member, or says by id that one is no longer on file', () => {
		expect(subjectFact({ kind: 'staff', id: 's-1', name: 'Priya Raman', deleted: false })).toEqual({
			label: 'Staff member',
			value: 'Priya Raman'
		});
		expect(subjectFact({ kind: 'staff', id: 's-2', deleted: false })).toEqual({
			label: 'Staff member',
			value: 'No longer on file (s-2)'
		});
		expect(subjectFact({ kind: 'practice', id: 'p-3', deleted: false })).toEqual({
			label: 'Practice',
			value: 'No longer on file (p-3)'
		});
	});
});

describe('readOperatorLog', () => {
	it('reads the first page, then the page after a cursor', async () => {
		const fetcher = vi.fn<typeof fetch>(async () => Response.json({ items: [], hasMore: false }));

		await readOperatorLog(undefined, fetcher);
		await readOperatorLog('next/page', fetcher);

		expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['/api/operator-log', '/api/operator-log?cursor=next%2Fpage']);
	});

	it('answers signed-out when the session has ended', async () => {
		// eslint-disable-next-line unicorn/no-null -- a Response with no body takes null
		const fetcher = vi.fn<typeof fetch>(async () => new Response(null, { status: 401 }));

		expect(await readOperatorLog(undefined, fetcher)).toEqual({ kind: 'signed-out' });
	});
});
