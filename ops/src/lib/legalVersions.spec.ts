/* eslint-disable unicorn/no-null -- doula-ops answers null for a version not yet published */
import { describe, expect, it, vi } from 'vitest';
import {
	groupLegalVersions,
	owners,
	readLegalVersionCheck,
	readLegalVersions,
	sendLegalPublication,
	type LegalVersion
} from './legalVersions.ts';

function version(document: LegalVersion['document'], date: string, publishedAt: string | null = null): LegalVersion {
	return {
		document,
		documentName: document === 'terms' ? 'Terms of Service' : 'Privacy Policy',
		version: date,
		change: `Change of ${date}.`,
		material: false,
		publishedAt
	};
}

const terms = (date: string, publishedAt: string | null = null) => version('terms', date, publishedAt);
const privacy = (date: string, publishedAt: string | null = null) => version('privacy', date, publishedAt);

function answering(status: number, body?: unknown) {
	return vi.fn<typeof fetch>(
		async () => new Response(body === undefined ? undefined : JSON.stringify(body), { status })
	);
}

describe('groupLegalVersions', () => {
	it('puts the newest version whose date has come in effect for each document, published or not', () => {
		expect(
			groupLegalVersions(
				[
					terms('2026-10-03', '2026-10-03T12:00:00Z'),
					terms('2026-09-29'),
					terms('2027-01-01'),
					privacy('2026-12-17'),
					privacy('2026-12-11')
				],
				'2026-12-17'
			)
		).toEqual({
			inEffect: [terms('2026-10-03', '2026-10-03T12:00:00Z'), privacy('2026-12-17')],
			coming: [terms('2027-01-01')],
			earlier: [privacy('2026-12-11'), terms('2026-09-29')]
		});
	});

	it('counts a version that takes effect today as in effect', () => {
		expect(groupLegalVersions([privacy('2026-12-17')], '2026-12-17').inEffect).toEqual([privacy('2026-12-17')]);
		expect(groupLegalVersions([privacy('2026-12-18')], '2026-12-17').inEffect).toEqual([]);
	});

	it('puts every version of a document that has not started under coming, nearest first', () => {
		expect(groupLegalVersions([terms('2027-03-01'), terms('2027-01-01')], '2026-12-17')).toEqual({
			inEffect: [],
			coming: [terms('2027-01-01'), terms('2027-03-01')],
			earlier: []
		});
	});

	it('orders coming and earlier across documents by date', () => {
		expect(
			groupLegalVersions(
				[privacy('2026-12-11'), terms('2026-09-29'), privacy('2027-03-01'), terms('2027-01-01'), privacy('2026-12-17'), terms('2026-10-03')],
				'2026-12-17'
			)
		).toEqual({
			inEffect: [privacy('2026-12-17'), terms('2026-10-03')],
			coming: [terms('2027-01-01'), privacy('2027-03-01')],
			earlier: [privacy('2026-12-11'), terms('2026-09-29')]
		});
	});

	it('keeps the order the documents arrived in when two share a date', () => {
		expect(
			groupLegalVersions(
				[
					terms('2027-01-01'),
					terms('2026-10-03'),
					terms('2026-09-29'),
					privacy('2027-01-01'),
					privacy('2026-09-29'),
					terms('2026-09-20'),
					privacy('2026-09-20')
				],
				'2026-12-17'
			)
		).toEqual({
			inEffect: [terms('2026-10-03'), privacy('2026-09-29')],
			coming: [terms('2027-01-01'), privacy('2027-01-01')],
			earlier: [terms('2026-09-29'), terms('2026-09-20'), privacy('2026-09-20')]
		});
	});

	it('has nothing in any group for an empty history', () => {
		expect(groupLegalVersions([], '2026-12-17')).toEqual({ inEffect: [], coming: [], earlier: [] });
	});
});

describe('owners', () => {
	it('counts the Owners a material version emails', () => {
		expect(owners(true, 1)).toBe('1 Owner');
		expect(owners(true, 4)).toBe('4 Owners');
	});

	it('says a version that is not material emails no one', () => {
		expect(owners(false, 0)).toBe('None. A version that is not material emails no one.');
	});
});

describe('readLegalVersions', () => {
	it('reads every version', async () => {
		const items = [
			{
				document: 'privacy',
				documentName: 'Privacy Policy',
				version: '2026-12-15',
				change: 'Names a processor.',
				material: true,
				publishedAt: null
			}
		];
		const fetcher = answering(200, { items });

		expect(await readLegalVersions(fetcher)).toEqual({ kind: 'ok', value: items });
		expect(fetcher).toHaveBeenCalledWith('/api/legal-versions', { credentials: 'include' });
	});

	it('sends a signed-out read to sign in', async () => {
		expect(await readLegalVersions(answering(401, { code: 'UNAUTHORIZED', message: 'Sign in' }))).toEqual({
			kind: 'signed-out'
		});
	});
});

describe('readLegalVersionCheck', () => {
	it('reads the version the address names', async () => {
		const check = {
			document: 'privacy',
			documentName: 'Privacy Policy',
			version: '2026-12-15',
			change: 'Names a processor.',
			material: true,
			owners: 4,
			publishedAt: null
		};
		const fetcher = answering(200, check);

		expect(await readLegalVersionCheck('privacy', '2026-12-15', fetcher)).toEqual({ kind: 'ok', value: check });
		expect(fetcher).toHaveBeenCalledWith('/api/legal-versions/privacy/2026-12-15', { credentials: 'include' });
	});

	it('says there is no such version', async () => {
		const message = 'There is no such version.';

		expect(await readLegalVersionCheck('cookies', '2026-12-15', answering(404, { code: 'NOT_FOUND', message }))).toEqual({
			kind: 'refused',
			errors: [{ message }]
		});
	});
});

describe('sendLegalPublication', () => {
	it('sends no fields under its key and hands back what changed', async () => {
		const publication = {
			document: 'privacy',
			documentName: 'Privacy Policy',
			version: '2026-12-15',
			material: true,
			publishedAt: '2026-11-02T14:00:00Z',
			queued: 4
		};
		const fetcher = answering(200, publication);

		expect(await sendLegalPublication('privacy', '2026-12-15', 'key-1', fetcher)).toEqual({
			kind: 'ok',
			value: publication
		});
		expect(fetcher).toHaveBeenCalledWith('/api/legal-versions/privacy/2026-12-15/publications', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
			body: '{}'
		});
	});

	it('asks for a fresh code again', async () => {
		expect(
			await sendLegalPublication(
				'privacy',
				'2026-12-15',
				'key-1',
				answering(403, { code: 'SECOND_FACTOR_REQUIRED', message: 'code' })
			)
		).toEqual({ kind: 'step-up' });
	});

	it('says why the Terms refuse it', async () => {
		const message = 'A material version has to take effect at least 30 days after the emails are sent.';

		expect(
			await sendLegalPublication('terms', '2026-11-20', 'key-1', answering(422, { code: 'FAILED_PRECONDITION', message }))
		).toEqual({ kind: 'refused', errors: [{ message }] });
	});
});
