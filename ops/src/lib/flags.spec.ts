import { describe, expect, it, vi } from 'vitest';
import {
	countOf,
	flagState,
	issueLink,
	listedPracticeLabel,
	readFlag,
	readSegment,
	requiredField,
	sendFlagEveryone,
	sendFlagPractice,
	sendFlagSegment,
	sendSegment,
	sendSegmentDeletion,
	sendSegmentName,
	sendSegmentPractice
} from './flags.ts';

const refused = (field: string) =>
	vi.fn<typeof fetch>(async () =>
		Response.json({ code: 'INVALID_ARGUMENT', message: 'Check', details: { [field]: 'No' } }, { status: 400 })
	);

const flag = { onForEveryone: false, practiceCount: 0, segmentCount: 0 };

describe('flagState', () => {
	it('says who a Flag is on for', () => {
		expect(flagState(flag)).toBe('Off');
		expect(flagState({ ...flag, onForEveryone: true, practiceCount: 2 })).toBe('On for everyone');
		expect(flagState({ ...flag, practiceCount: 1 })).toBe('Off, except for 1 Practice');
		expect(flagState({ ...flag, segmentCount: 2 })).toBe('Off, except for 2 Segments');
		expect(flagState({ ...flag, practiceCount: 2, segmentCount: 1 })).toBe('Off, except for 2 Practices and 1 Segment');
	});
});

describe('the words around a Flag', () => {
	it('counts, links and names', () => {
		expect(countOf(0, 'Practice')).toBe('0 Practices');
		expect(issueLink(2732)).toEqual({ href: 'https://github.com/markgoho/doula-cloud/issues/2732', label: '#2732' });
		expect(listedPracticeLabel({ id: 'p-1', name: 'Rooted', deleted: false })).toBe('Rooted');
		expect(listedPracticeLabel({ id: 'p-1', name: 'Rooted', deleted: true })).toBe('Rooted (deleted)');
	});

	it('refuses a field left blank', () => {
		expect(requiredField('  ', 'Enter a Practice ID', 'practice-id')).toEqual([{ message: 'Enter a Practice ID', targetId: 'practice-id' }]);
		expect(requiredField('p-1', 'Enter a Practice ID', 'practice-id')).toEqual([]);
	});
});

describe('the reads', () => {
	it('put the key and the id in the path', async () => {
		const fetcher = vi.fn<typeof fetch>(async () => Response.json({}));

		await readFlag('new/thing', fetcher);
		await readSegment('s-1', fetcher);

		expect(fetcher.mock.calls.map(([path]) => path)).toEqual(['/api/flags/new%2Fthing', '/api/segments/s-1']);
	});
});

describe('the changes', () => {
	it.each([
		['/api/flags/example/everyone', { on: true }, (f: typeof fetch) => sendFlagEveryone('example', true, 'k', f)],
		['/api/flags/example/practices', { practiceId: 'p-1', on: false }, (f: typeof fetch) => sendFlagPractice('example', 'p-1', false, 'k', f)],
		['/api/flags/example/segments', { segmentId: 's-1', on: true }, (f: typeof fetch) => sendFlagSegment('example', 's-1', true, 'k', f)],
		['/api/segments', { name: 'Founding' }, (f: typeof fetch) => sendSegment('Founding', 'k', f)],
		['/api/segments/s-1/name', { name: 'First' }, (f: typeof fetch) => sendSegmentName('s-1', 'First', 'k', f)],
		['/api/segments/s-1/practices', { practiceId: 'p-1', in: true }, (f: typeof fetch) => sendSegmentPractice('s-1', 'p-1', true, 'k', f)],
		['/api/segments/s-1/deletion', {}, (f: typeof fetch) => sendSegmentDeletion('s-1', 'k', f)]
	])('%s is sent under its key', async (path, body, send) => {
		const fetcher = vi.fn<typeof fetch>(async () => Response.json({}));

		expect(await send(fetcher)).toEqual({ kind: 'ok', value: {} });

		expect(fetcher).toHaveBeenCalledWith(path, {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'k' },
			body: JSON.stringify(body)
		});
	});

	it('point a refusal at the field it is about', async () => {
		const targets = [
			await sendFlagPractice('example', 'p', true, 'k', refused('practiceId')),
			await sendFlagSegment('example', 's', true, 'k', refused('segmentId')),
			await sendSegment('', 'k', refused('name'))
		];

		expect(targets).toEqual(
			['practice-id', 'segment', 'segment-name'].map((targetId) => ({ kind: 'refused', errors: [{ message: 'No', targetId }] }))
		);
	});
});
