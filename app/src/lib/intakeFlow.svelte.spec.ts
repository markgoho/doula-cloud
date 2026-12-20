import { describe, expect, it, vi } from 'vitest';
import { IntakeFlow, intakeFlow } from './intakeFlow.svelte.js';
import { PAGE_UNREAD_WORDS } from './readWords.js';

function jsonResponse(body: unknown, status = 200): Response {
	return Response.json(body, {
		status,
		headers: { 'Content-Type': 'application/json' }
	});
}

function fetcherFor(fields: unknown[] = [], practiceName = 'Highland Midwifery') {
	return vi.fn(async (path: string) =>
		jsonResponse(path.endsWith('/session') ? { practiceName } : { fields })
	);
}

describe('IntakeFlow', () => {
	it('has read nothing until it is asked to load', () => {
		const flow = new IntakeFlow();

		expect(flow.read.state).toEqual({ status: 'loading' });
		expect(flow.practiceName).toBe('');
		expect(flow.fields).toEqual([]);
	});

	it('reads the Practice name and its Client Field Template', async () => {
		const flow = new IntakeFlow();

		await flow.load(fetcherFor([{ id: 'a', type: 'short_text', label: 'Allergies', order: 0, archived: false }]), 'p1');

		expect(flow.read.isLoaded).toBe(true);
		expect(flow.practiceName).toBe('Highland Midwifery');
		expect(flow.sections).toEqual([
			{ heading: 'Highland Midwifery', fields: [expect.objectContaining({ id: 'a' })] }
		]);
		expect(flow.steps).toHaveLength(6);
	});

	// #432: a Practice that has added nothing gets five steps, not six
	// with an empty one.
	it('is five steps for a Practice that has added no fields', async () => {
		const flow = new IntakeFlow();

		await flow.load(fetcherFor(), 'p1');

		expect(flow.steps).toHaveLength(5);
	});

	it('does not ask again for a Practice it has already read', async () => {
		const flow = new IntakeFlow();
		const fetcher = fetcherFor();

		await flow.load(fetcher, 'p1');
		await flow.load(fetcher, 'p1');

		expect(fetcher).toHaveBeenCalledTimes(2);
	});

	it('reads again when the Practice changes', async () => {
		const flow = new IntakeFlow();
		const fetcher = fetcherFor();

		await flow.load(fetcher, 'p1');
		await flow.load(fetcher, 'p2');

		expect(fetcher).toHaveBeenCalledTimes(4);
		expect(flow.practiceId).toBe('p2');
	});

	it('says what refused it when the template cannot be read', async () => {
		const flow = new IntakeFlow();
		const fetcher = vi.fn(async (path: string) =>
			path.endsWith('/session')
				? jsonResponse({ practiceName: 'Highland Midwifery' })
				: new Response('the template is unreadable', { status: 500 })
		);

		await flow.load(fetcher, 'p1');

		expect(flow.read.state).toEqual({ status: 'failed', message: expect.any(String) as string });
	});

	it('says what refused it when the Practice name cannot be read', async () => {
		const flow = new IntakeFlow();
		const fetcher = vi.fn(async () => new Response('', { status: 403 }));

		await flow.load(fetcher, 'p1');

		expect(flow.read.state.status).toBe('failed');
	});

	it('reports a thrown non-Error as a failure to load', async () => {
		const flow = new IntakeFlow();
		const fetcher = vi.fn(() => {
			// eslint-disable-next-line @typescript-eslint/only-throw-error -- the test is of a non-Error rejection
			throw 'dropped';
		});

		await flow.load(fetcher, 'p1');

		expect(flow.read.state).toEqual({ status: 'failed', message: PAGE_UNREAD_WORDS });
	});

	it('tries again after a failure', async () => {
		const flow = new IntakeFlow();
		const failing = vi.fn(async () => new Response('', { status: 500 }));
		await flow.load(failing, 'p1');

		await flow.load(fetcherFor(), 'p1');

		expect(flow.read.isLoaded).toBe(true);
	});

	// The latest Practice's read wins: one asked for earlier that answers
	// later is dropped.
	it('drops a read for a Practice that answers after another was asked for', async () => {
		const flow = new IntakeFlow();
		const answerSession = Promise.withResolvers<Response>();
		const slow = vi.fn((path: string) =>
			path.endsWith('/session')
				? answerSession.promise
				: Promise.resolve(jsonResponse({ fields: [] }))
		);
		const pending = flow.load(slow, 'p1');

		await flow.load(fetcherFor([], 'Second Practice'), 'p2');
		answerSession.resolve(jsonResponse({ practiceName: 'First Practice' }));
		await pending;

		expect(flow.practiceName).toBe('Second Practice');
	});

	it('exports one flow the whole sequence shares', () => {
		expect(intakeFlow).toBeInstanceOf(IntakeFlow);
	});
});
