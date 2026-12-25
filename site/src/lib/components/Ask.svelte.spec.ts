import { page as testPage, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { AskPageCopy } from '#lib/ask.js';
import Ask from './Ask.svelte';

const copy: AskPageCopy = {
	page: {
		title: 'Title', description: 'About', heading: 'Heading', lead: 'Lead', notice: 'Notice', 'notice-link': 'Privacy Policy',
		starters: 'Press a question', label: 'Your question', button: 'Ask', writing: 'Writing the answer', ready: 'Answer ready', source: 'Automated answer, from'
	},
	lines: {
		'try-again': 'Not answered. Try again.', empty: 'Enter your question', 'too-long': 'Too long', 'limit-hour': '10 this hour', 'limit-day': '30 today',
		unavailable: 'Not right now', 'no-script': 'Turn on JavaScript'
	},
	questions: [
		{ name: 'cost', page: '/ask', question: 'What does it cost?' },
		{ name: 'twins', page: '/pricing', question: 'Do twins cost more?' }
	]
};

function answer(body: unknown, status = 200): Response {
	return Response.json(body, { status });
}

const pricing = { path: '/pricing', title: 'Pricing' };
const answered = (words = '$20 a birth.', id = 'id') => answer({ id, outcome: 'answered', answer: words, pages: [pricing] });

const box = testPage.getByLabelText('Your question');
const button = testPage.getByRole('button', { name: 'Ask' });

function bodyOf(send: ReturnType<typeof vi.fn>, call: number): Record<string, unknown> {
	const [, init] = send.mock.calls[call] as [string, RequestInit];
	return JSON.parse(init.body as string) as Record<string, unknown>;
}

async function mount(...replies: (Response | Error | Promise<Response>)[]) {
	const send = vi.fn();
	for (const reply of replies) {
		if (reply instanceof Error) send.mockRejectedValueOnce(reply);
		else send.mockReturnValueOnce(Promise.resolve(reply));
	}
	await render(Ask, { copy, send });
	await expect.element(button).toBeEnabled();
	return send;
}

async function type(words: string) {
	await box.fill(words);
	await button.click();
}

afterEach(() => {
	history.replaceState(history.state, '', location.pathname);
});

describe('asking at /ask (#4578)', () => {
	it('keeps every answer on the page in order, with the box after the last', async () => {
		const send = await mount(answered('One.', 'id-1'), answered('Two.'));
		await type('First?');
		await expect.element(testPage.getByText('One.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
		await expect.element(testPage.getByText('Press a question')).not.toBeInTheDocument();
		await expect.element(box).toHaveValue('');
		await type('Second?');
		await expect.element(testPage.getByText('Two.')).toBeVisible();
		expect(testPage.getByRole('heading').elements().map((heading) => heading.textContent)).toEqual(['First?', 'Second?']);
		expect(send.mock.calls[0]?.[0]).toBe('/api/public/questions');
		expect(bodyOf(send, 0)).toEqual({ question: 'First?', earlier: [], website: '' });
		expect(bodyOf(send, 1)).toEqual({ question: 'Second?', earlier: ['id-1'], website: '' });
	});

	it('sends no more than the last three ids, and none from a question with no answer', async () => {
		const send = await mount(answered('1', 'id-1'), answered('2', 'id-2'), answer({ outcome: 'failed', answer: 'No answer.' }), answered('4', 'id-3'), answered('5', 'id-4'), answered('6'));
		for (const words of ['1', '2', '3', '4', '5', '6']) {
			await type(words);
			await expect.element(testPage.getByRole('heading', { name: words, exact: true })).toBeVisible();
			await expect.element(testPage.getByRole('status')).toHaveTextContent('Answer ready');
		}
		expect(bodyOf(send, 5)['earlier']).toEqual(['id-2', 'id-3', 'id-4']);
	});

	it('tells a screen reader when it is writing and when it is done, and puts focus on the question', async () => {
		const { promise, resolve } = Promise.withResolvers<Response>();
		const send = await mount(promise);
		await box.fill('Is it slow?');
		await userEvent.keyboard('{Tab}{Enter}');
		await expect.element(testPage.getByRole('heading', { name: 'Is it slow?' })).toHaveFocus();
		await expect.element(testPage.getByRole('status')).toHaveTextContent('Writing the answer');
		await box.fill('Another');
		document.querySelector('form')?.requestSubmit();
		resolve(answered());
		await expect.element(testPage.getByRole('status')).toHaveTextContent('Answer ready');
		expect(send).toHaveBeenCalledOnce();
	});

	it('refuses an empty and an overlong question beside the box, and keeps the words', async () => {
		const send = await mount();
		await type(' ');
		await expect.element(testPage.getByText('Enter your question')).toBeVisible();
		await expect.element(box).toHaveFocus();
		const long = 'x'.repeat(501);
		await type(long);
		await expect.element(testPage.getByText('Too long')).toBeVisible();
		await expect.element(box).toHaveValue(long);
		await expect.element(box).toHaveAttribute('aria-invalid', 'true');
		expect(send).not.toHaveBeenCalled();
	});

	it('shows the count within 100 characters of the limit, and not before', async () => {
		await mount();
		await box.fill('x'.repeat(400));
		expect(document.querySelector('.count')).toBeNull();
		await box.fill('x'.repeat(401));
		await expect.element(testPage.getByText('You have 99 characters remaining').last()).toBeInTheDocument();
	});

	it('keeps the words when the connection drops, and asks again with them', async () => {
		const send = await mount(new TypeError('offline'), answered());
		await type('Still there?');
		await expect.element(testPage.getByText('Not answered. Try again.')).toBeVisible();
		await expect.element(box).toHaveValue('Still there?');
		await expect.element(box).toHaveFocus();
		await button.click();
		await expect.element(testPage.getByText('$20 a birth.')).toBeVisible();
		expect(bodyOf(send, 1)['question']).toBe('Still there?');
	});

	it('says nothing is ready when a later question gets no answer', async () => {
		await mount(answered('One.'), new TypeError('offline'));
		await type('First?');
		await expect.element(testPage.getByText('One.')).toBeVisible();
		await type('Second?');
		await expect.element(testPage.getByText('Not answered. Try again.')).toBeVisible();
		await expect.element(testPage.getByRole('status')).toHaveTextContent(/^$/);
	});

	it('keeps what is typed while an answer is being written', async () => {
		const { promise, resolve } = Promise.withResolvers<Response>();
		await mount(promise);
		await type('First?');
		await box.fill('And next?');
		resolve(answer({ outcome: 'busy', answer: 'x', pages: [] }));
		await expect.element(box).toHaveValue('First?\nAnd next?');
	});

	it('keeps a half-typed question when one is pressed', async () => {
		await mount(answered());
		await box.fill('Half a');
		await testPage.getByRole('link', { name: 'What does it cost?' }).click();
		await expect.element(testPage.getByText('$20 a birth.')).toBeVisible();
		await expect.element(box).toHaveValue('Half a');
	});

	it.each([['the hour', 'hour', '10 this hour'], ['the day', 'day', '30 today'], ['the site', 'site', 'Not right now']])('takes the box away at the limit for %s', async (_, reason, words) => {
		await mount(answer({ reason, message: 'never shown' }, 429));
		await type('One more?');
		await expect.element(testPage.getByText(words)).toBeVisible();
		await expect.element(box).not.toBeInTheDocument();
	});

	it('links the guide a fixed line names, with no line about an automated answer', async () => {
		await mount(answer({ id: 'a', outcome: 'turned_away', answer: 'Ask a lawyer. See Pricing\n\nor hello@doula.cloud', pages: [], guide: pricing }));
		await type('Is it legal?');
		await expect.element(testPage.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
		await expect.element(testPage.getByRole('link', { name: 'hello@doula.cloud' })).toHaveAttribute('href', 'mailto:hello@doula.cloud');
		await expect.element(testPage.getByText('Automated answer, from')).not.toBeInTheDocument();
	});

	it('prints markup as text', async () => {
		await mount(answered('<img src=x> [a](b)'));
		await type('Hi');
		await expect.element(testPage.getByText('<img src=x> [a](b)')).toBeVisible();
	});
});

describe('a question to press (#4427)', () => {
	it('is asked in place by its name', async () => {
		const send = await mount(answered());
		await testPage.getByRole('link', { name: 'What does it cost?' }).click();
		await expect.element(testPage.getByRole('heading', { name: 'What does it cost?' })).toBeVisible();
		expect(bodyOf(send, 0)).toEqual({ pressed: 'cost', earlier: [], website: '' });
		expect(location.hash).toBe('');
	});

	it('is asked once on arrival, and is gone from the address', async () => {
		history.replaceState(history.state, '', '#twins');
		const send = await mount(answered());
		await expect.element(testPage.getByRole('heading', { name: 'Do twins cost more?' })).toBeVisible();
		await vi.waitFor(() => {
			expect(send).toHaveBeenCalledOnce();
		});
		expect(bodyOf(send, 0)['pressed']).toBe('twins');
		expect(location.href).not.toContain('#');
	});

	it('asks nothing for a name it does not have', async () => {
		history.replaceState(history.state, '', '#nothing');
		const send = await mount();
		expect(send).not.toHaveBeenCalled();
	});

	it('is still the pressed one when it is asked again unchanged, and typed when it is not', async () => {
		const send = await mount(new TypeError('offline'), new TypeError('offline'), answered());
		await testPage.getByRole('link', { name: 'What does it cost?' }).click();
		await expect.element(box).toHaveValue('What does it cost?');
		await button.click();
		await vi.waitFor(() => {
			expect(send).toHaveBeenCalledTimes(2);
		});
		await expect.element(testPage.getByText('Not answered. Try again.')).toBeVisible();
		await type('What does it cost in all?');
		await expect.element(testPage.getByText('$20 a birth.')).toBeVisible();
		expect(bodyOf(send, 1)['pressed']).toBe('cost');
		expect(bodyOf(send, 2)['question']).toBe('What does it cost in all?');
	});
});
