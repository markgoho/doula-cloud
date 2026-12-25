import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../../app/src/lib/styles/app.css';
import OpenedQuestion from './OpenedQuestion.svelte';
import type { MarkView, QuestionView } from '../questions.ts';

const askedAt = '2026-12-20T15:30:00Z';

function view(id: string, over: Partial<QuestionView> = {}): QuestionView {
	return {
		id,
		question: `Question ${id}`,
		askedAt,
		kind: 'product',
		outcome: 'answered',
		answer: 'It costs $25 a birth.',
		pages: [],
		sourceVersion: 'abc123',
		marks: [],
		run: [{ id, question: `Question ${id}`, askedAt, kind: 'product', outcome: 'answered' }],
		...over
	};
}

type Sent = { path: string; body: Record<string, unknown> | undefined };

function bodyOf(init: RequestInit | undefined): Record<string, unknown> {
	return JSON.parse(init?.body as string) as Record<string, unknown>;
}

function answering(respond: (sent: Sent) => unknown) {
	return vi.fn<typeof fetch>(async (input, init) => {
		const answered = await respond({ path: input as string, body: init?.body === undefined ? undefined : bodyOf(init) });
		return answered instanceof Response ? answered : Response.json(answered);
	});
}

function refused(status: number, message: string, details?: Record<string, string>) {
	return Response.json({ code: 'INVALID_ARGUMENT', message, details }, { status });
}

function opened(fetcher: typeof fetch, over: { onmarked?: (question: QuestionView) => void; onsignedout?: () => void } = {}) {
	return render(OpenedQuestion, {
		questionId: 'q-1',
		backHref: '/questions?show=answered',
		onmarked: vi.fn(),
		onsignedout: vi.fn(),
		fetcher,
		...over
	});
}

describe('OpenedQuestion', () => {
	beforeEach(() => page.viewport(1440, 800));

	it('is a page of its own, with a way back, its pages and the ones asked with it', async () => {
		const run = ['q-0', 'q-1'].map((id) => ({ id, question: `Question ${id}`, askedAt, kind: 'product', outcome: 'answered' }) as const);

		await opened(answering(() => view('q-1', { pages: ['/pricing', 'facts'], run })));

		await expect.element(page.getByRole('heading', { level: 1, name: 'Question q-1' })).toHaveFocus();
		await expect.element(page.getByText('It costs $25 a birth.')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Back to Questions' })).toHaveAttribute('href', '/questions?show=answered');
		await expect.element(page.getByRole('link', { name: '/pricing' })).toHaveAttribute('href', 'https://doula.cloud/pricing');
		await expect.element(page.getByText('The Facts file')).toBeVisible();
		await expect.element(page.getByRole('link', { name: /^Question q-0/ })).toHaveAttribute('href', '/questions/q-0');
		await expect.element(page.getByRole('link', { name: /^Question q-1/ })).toHaveAttribute('aria-current', 'true');
		await expect.element(page.getByRole('link', { name: 'Delete this question' })).toHaveAttribute('href', '/questions/q-1/delete');
	});

	it('marks a question Fix this once it says what to fix, then takes the mark off', async () => {
		let marks: MarkView[] = [];
		const onmarked = vi.fn<(question: QuestionView) => void>();
		const fetcher = answering(({ path, body }) => {
			if (!path.endsWith('/marks')) return view('q-1', { marks });
			if (body?.note === '') return refused(400, 'Enter what to fix', { note: 'Enter what to fix' });
			marks = body?.on === true
				? [{ mark: 'fix_this', note: String(body.note), markedBy: 'Mark Goho', markedAt: askedAt, issue: { state: 'pending', attempts: 0 } }]
				: [];
			return { mark: 'fix_this', on: body?.on };
		});
		await opened(fetcher, { onmarked });

		await page.getByRole('button', { name: 'Mark “Fix this”' }).click();
		const note = page.getByRole('textbox', { name: 'What to fix' });
		await expect.element(note).toHaveAttribute('aria-invalid', 'true');

		await note.fill('The price changed.');
		await page.getByRole('button', { name: 'Mark “Fix this”' }).click();

		await expect.element(page.getByText('The price changed.')).toBeVisible();
		await expect.element(page.getByText('Waiting to open')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Remove “Fix this”' })).toHaveFocus();
		expect(onmarked.mock.lastCall![0].marks).toHaveLength(1);

		await page.getByRole('button', { name: 'Remove “Fix this”' }).click();

		await expect.element(note).toHaveValue('');
		expect(onmarked.mock.lastCall![0].marks).toEqual([]);
	});

	it('marks a question Write about this with no note', async () => {
		let marks: MarkView[] = [];
		const fetcher = answering(({ path }) => {
			if (!path.endsWith('/marks')) return view('q-1', { marks });
			marks = [{ mark: 'write_about_this', markedBy: 'Mark Goho', markedAt: askedAt }];
			return { mark: 'write_about_this', on: true };
		});
		await opened(fetcher);

		await page.getByRole('button', { name: 'Mark “Write about this”' }).click();

		await expect.element(page.getByText('Mark Goho')).toBeVisible();
		const [, init] = fetcher.mock.calls.find(([path]) => (path as string).endsWith('/marks'))!;
		expect(bodyOf(init)).toEqual({ mark: 'write_about_this', on: true });
	});

	it('says why a question can’t be shown, and still leads back', async () => {
		await opened(answering(() => refused(404, 'There is no question at this address.')));

		await expect.element(page.getByText('There is no question at this address.')).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 1, name: 'Question' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Back to Questions' })).toBeVisible();
	});

	it.each(['/api/questions/q-1', '/api/questions/q-1/marks'])('hands an ended session back from %s', async (ended) => {
		const onsignedout = vi.fn();
		await opened(answering(({ path }) => (path === ended ? refused(401, 'ended') : view('q-1'))), { onsignedout });
		if (ended.endsWith('/marks')) await page.getByRole('button', { name: 'Mark “Write about this”' }).click();

		await vi.waitFor(() => expect(onsignedout).toHaveBeenCalled());
	});

	it('keeps long words inside a 320px page', async () => {
		await page.viewport(320, 700);
		const long = 'supercalifragilistic'.repeat(12);

		await opened(answering(() => view('q-1', { question: long, answer: long, pages: [`/${long}`] })));

		await expect.element(page.getByRole('heading', { level: 1, name: long })).toBeVisible();
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
	});
});
