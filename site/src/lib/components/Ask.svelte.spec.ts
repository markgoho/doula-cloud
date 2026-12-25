import { page as testPage, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '../../../../app/src/lib/styles/app.css';
import type { AskPageCopy } from '#lib/ask.js';
import Ask from './Ask.svelte';

const copy: AskPageCopy = {
	page: {
		title: 'Title', description: 'About', heading: 'Heading', lead: 'Lead', notice: 'Notice', 'notice-link': 'Privacy Policy',
		starters: 'Press a question', label: 'Your question', button: 'Ask', writing: 'Writing the answer', ready: 'Answer ready', source: 'Automated answer, from',
		more: 'More questions', asked: 'You asked', 'key-enter': 'ask', 'key-down': 'choose', 'key-down-name': 'Down', 'key-escape': 'clear'
	},
	lines: {
		'try-again': 'Not answered. Try again.', empty: 'Enter your question', 'too-long': 'Too long', 'limit-hour': '10 this hour', 'limit-day': '30 today',
		unavailable: 'Not right now', 'no-script': 'Turn on JavaScript'
	},
	questions: [
		{ name: 'cost', page: '/ask', question: 'What does it cost?' },
		{ name: 'data-out', page: '/ask', question: 'Can I get my data out?' },
		{ name: 'twins', page: '/pricing', question: 'Do twins cost more?' },
		{ name: 'visits', page: '/', question: 'Can clients book?' }
	],
	saved: []
};

function answer(body: unknown, status = 200): Response {
	return Response.json(body, { status });
}

const pricing = { path: '/pricing', title: 'Pricing' };
const answered = (words = '$20 a birth.', id = 'id') => answer({ id, outcome: 'answered', answer: words, pages: [pricing] });

const box = testPage.getByLabelText('Your question');
const button = testPage.getByRole('button', { name: 'Ask', exact: true });
const status = testPage.getByRole('status');
const heading = (name: string) => testPage.getByRole('heading', { name, exact: true });
const link = (name: string) => testPage.getByRole('link', { name });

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
	it('shows one answer at a time, with the box and the earlier questions still there', async () => {
		const send = await mount(answered('One.', 'id-1'), answered('Two.'));
		await type('First?');
		await expect.element(testPage.getByText('One.', { exact: true })).toBeVisible();
		await expect.element(link('Pricing')).toHaveAttribute('href', '/pricing');
		await expect.element(link('What does it cost?')).not.toBeInTheDocument();
		await expect.element(testPage.getByText('You asked')).not.toBeInTheDocument();
		await expect.element(box).toHaveValue('');
		await type('Second?');
		await expect.element(testPage.getByText('Two.', { exact: true })).toBeVisible();
		await expect.element(heading('First?')).not.toBeInTheDocument();
		await testPage.getByRole('button', { name: 'First?' }).click();
		await expect.element(testPage.getByText('One.', { exact: true })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'First?' })).toHaveAttribute('aria-current', 'true');
		await expect.element(box).toHaveFocus();
		expect(send.mock.calls[0]?.[0]).toBe('/api/public/questions');
		expect(bodyOf(send, 0)).toEqual({ question: 'First?', earlier: [], website: '' });
		expect(bodyOf(send, 1)).toEqual({ question: 'Second?', earlier: ['id-1'], website: '' });
	});

	it('sends no more than the last three ids, and none from a question with no answer', async () => {
		const send = await mount(answered('1', 'id-1'), answered('2', 'id-2'), answer({ outcome: 'failed', answer: 'No answer.' }), answered('4', 'id-3'), answered('5', 'id-4'), answered('6'));
		for (const words of ['1', '2', '3', '4', '5', '6']) {
			await type(words);
			await expect.element(heading(words)).toBeVisible();
			await expect.element(status).toHaveTextContent('Answer ready');
		}
		expect(bodyOf(send, 5)['earlier']).toEqual(['id-2', 'id-3', 'id-4']);
	});

	it('tells a screen reader when it is writing, then the answer, and keeps focus in the box', async () => {
		const { promise, resolve } = Promise.withResolvers<Response>();
		const send = await mount(promise);
		await type('Is it slow?');
		await expect.element(box).toHaveFocus();
		await expect.element(status).toHaveTextContent('Writing the answer');
		await box.fill('Another');
		document.querySelector('form')?.requestSubmit();
		await expect.element(box).toHaveValue('Another');
		resolve(answered());
		await expect.element(status).toHaveTextContent('Answer ready. $20 a birth.');
		expect(send).toHaveBeenCalledOnce();
	});

	it('leaves an earlier answer open when the next one arrives', async () => {
		const { promise, resolve } = Promise.withResolvers<Response>();
		await mount(answered('One.'), promise);
		await type('First?');
		await expect.element(testPage.getByText('One.', { exact: true })).toBeVisible();
		await type('Second?');
		await testPage.getByRole('button', { name: 'First?' }).click();
		resolve(answered('Two.'));
		await expect.element(button).not.toHaveAttribute('aria-busy', 'true');
		await expect.element(heading('First?')).toBeVisible();
		await testPage.getByRole('button', { name: 'Second?' }).click();
		await expect.element(testPage.getByText('Two.', { exact: true })).toBeVisible();
	});

	it('leaves an earlier answer open when the next one never comes', async () => {
		const { promise, reject } = Promise.withResolvers<Response>();
		await mount(answered('One.'), promise);
		await type('First?');
		await expect.element(testPage.getByText('One.', { exact: true })).toBeVisible();
		await type('Second?');
		await testPage.getByRole('button', { name: 'First?' }).click();
		reject(new TypeError('offline'));
		await expect.element(testPage.getByText('Not answered. Try again.')).toBeVisible();
		await expect.element(heading('First?')).toBeVisible();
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
		await expect.element(testPage.getByText('$20 a birth.', { exact: true })).toBeVisible();
		expect(bodyOf(send, 1)['question']).toBe('Still there?');
	});

	it('says nothing is ready when a later question gets no answer', async () => {
		await mount(answered('One.'), new TypeError('offline'));
		await type('First?');
		await expect.element(testPage.getByText('One.', { exact: true })).toBeVisible();
		await type('Second?');
		await expect.element(testPage.getByText('Not answered. Try again.')).toBeVisible();
		await expect.element(status).toHaveTextContent(/^$/);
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
		await link('What does it cost?').click();
		await expect.element(testPage.getByText('$20 a birth.', { exact: true })).toBeVisible();
		await expect.element(box).toHaveValue('Half a');
	});

	it.each([['the hour', 'hour', '10 this hour'], ['the day', 'day', '30 today'], ['the site', 'site', 'Not right now']])('takes the box away at the limit for %s', async (_, reason, words) => {
		await mount(answer({ reason, message: 'never shown' }, 429));
		await type('One more?');
		await expect.element(testPage.getByText(words, { exact: true })).toBeVisible();
		await expect.element(box).not.toBeInTheDocument();
		await expect.element(heading('One more?')).toHaveFocus();
		await expect.element(link('What does it cost?')).not.toBeInTheDocument();
	});

	it('links the guide a fixed line names, with no line about an automated answer', async () => {
		await mount(answer({ id: 'a', outcome: 'turned_away', answer: 'Ask a lawyer. See Pricing\n\nor hello@doula.cloud', pages: [], guides: [pricing] }));
		await type('Is it legal?');
		await expect.element(testPage.getByRole('link', { name: 'Pricing' })).toHaveAttribute('href', '/pricing');
		await expect.element(testPage.getByRole('link', { name: 'hello@doula.cloud' })).toHaveAttribute('href', 'mailto:hello@doula.cloud');
		await expect.element(testPage.getByText('Automated answer, from')).not.toBeInTheDocument();
	});

	it('prints markup as text', async () => {
		await mount(answered('<img src=x> [a](b)'));
		await type('Hi');
		await expect.element(testPage.getByText('<img src=x> [a](b)', { exact: true })).toBeVisible();
	});
});

it('leaves most of the row to the words at 320px', async () => {
	await testPage.viewport(320, 640);
	await mount();
	expect(box.element().getBoundingClientRect().width).toBeGreaterThan(button.element().getBoundingClientRect().width);
});

describe('by keyboard (#4568)', () => {
	it('starts in the box, and Enter asks while Shift+Enter starts a line', async () => {
		const send = await mount(answered());
		await expect.element(box).toHaveFocus();
		await userEvent.keyboard('Two{Shift>}{Enter}{/Shift}lines');
		expect(send).not.toHaveBeenCalled();
		await userEvent.keyboard('{Enter}');
		await expect.element(testPage.getByText('$20 a birth.', { exact: true })).toBeVisible();
		expect(bodyOf(send, 0)['question']).toBe('Two\nlines');
		await expect.element(box).toHaveFocus();
	});

	it('leaves Enter alone while a word is being composed, and on the button', async () => {
		const send = await mount(answered());
		await box.fill('日本');
		const composing = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });
		box.element().dispatchEvent(composing);
		expect(composing.defaultPrevented).toBe(false);
		await userEvent.keyboard('{Tab}{Enter}');
		await expect.element(testPage.getByText('$20 a birth.', { exact: true })).toBeVisible();
		expect(send).toHaveBeenCalledOnce();
	});

	it('goes down into the questions and back up to the box', async () => {
		const send = await mount(answered());
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(link('What does it cost?')).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(link('Can I get my data out?')).toHaveFocus();
		await userEvent.keyboard('{ArrowUp}{ArrowUp}');
		await expect.element(box).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
		await expect.element(link('Do twins cost more?')).toHaveFocus();
		await userEvent.keyboard('{Enter}');
		await expect.element(testPage.getByText('$20 a birth.', { exact: true })).toBeVisible();
		expect(bodyOf(send, 0)['pressed']).toBe('twins');
		await expect.element(box).toHaveFocus();
	});

	it('types into the box from the questions, and leaves the browser its own keys', async () => {
		await mount();
		await userEvent.keyboard('{ArrowDown}h');
		await expect.element(box).toHaveValue('h');
		await expect.element(box).toHaveFocus();
		await userEvent.keyboard('{ArrowDown}{Control>}c{/Control}');
		await expect.element(link('What does it cost?')).toHaveFocus();
		await userEvent.keyboard('{Escape}');
		await expect.element(box).toHaveFocus();
		await expect.element(box).toHaveValue('');
	});

	it('moves down inside a question of several lines before it leaves the box', async () => {
		await mount();
		await box.fill('One\nTwo');
		(box.element() as HTMLTextAreaElement).setSelectionRange(0, 0);
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(box).toHaveFocus();
	});

	it('brings the last question back with Up, and clears with Escape', async () => {
		await mount(answered());
		await userEvent.keyboard('{ArrowUp}');
		await expect.element(box).toHaveValue('');
		await type('First?');
		await expect.element(testPage.getByText('$20 a birth.', { exact: true })).toBeVisible();
		await userEvent.keyboard('{ArrowUp}');
		await expect.element(box).toHaveValue('First?');
		await userEvent.keyboard('{Escape}');
		await expect.element(box).toHaveValue('');
	});

	it('lets go of the box on a touch screen, so its keyboard does not cover the answer', async () => {
		vi.spyOn(globalThis, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
		await mount(answered());
		await expect.element(box).not.toHaveFocus();
		await type('First?');
		await expect.element(testPage.getByText('$20 a birth.', { exact: true })).toBeVisible();
		await expect.element(box).not.toHaveFocus();
		vi.restoreAllMocks();
	});
});

describe('a question to press (#4427)', () => {
	it('is asked in place by its name', async () => {
		const send = await mount(answered());
		await link('What does it cost?').click();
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
		await link('What does it cost?').click();
		await expect.element(box).toHaveValue('What does it cost?');
		await button.click();
		await vi.waitFor(() => {
			expect(send).toHaveBeenCalledTimes(2);
		});
		await expect.element(testPage.getByText('Not answered. Try again.')).toBeVisible();
		await type('What does it cost in all?');
		await expect.element(testPage.getByText('$20 a birth.', { exact: true })).toBeVisible();
		expect(bodyOf(send, 1)['pressed']).toBe('cost');
		expect(bodyOf(send, 2)['question']).toBe('What does it cost in all?');
	});

	it('comes up when what is typed is like it, over an answer too', async () => {
		await mount(answered('One.'), answered('Two.'));
		await type('First?');
		await expect.element(testPage.getByText('One.', { exact: true })).toBeVisible();
		await box.fill('and for twins');
		await expect.element(link('Do twins cost more?')).toBeVisible();
		await expect.element(link('What does it cost?')).not.toBeInTheDocument();
		await testPage.getByRole('button', { name: 'First?' }).click();
		await expect.element(box).toHaveValue('');
		await box.fill('and for twins');
		await link('Do twins cost more?').click();
		await expect.element(testPage.getByText('Two.', { exact: true })).toBeVisible();
		await expect.element(box).toHaveValue('');
	});

	it('is not asked twice: the answer it had comes back', async () => {
		const send = await mount(answered('One.'));
		await link('What does it cost?').click();
		await expect.element(testPage.getByText('One.', { exact: true })).toBeVisible();
		await testPage.getByRole('button', { name: 'More questions' }).click();
		await expect.element(link('What does it cost?')).toHaveFocus();
		await link('What does it cost?').click();
		await expect.element(testPage.getByText('One.', { exact: true })).toBeVisible();
		expect(send).toHaveBeenCalledOnce();
	});

	it('waits while an answer is being written', async () => {
		const { promise, resolve } = Promise.withResolvers<Response>();
		const send = await mount(promise);
		await type('First?');
		await testPage.getByRole('button', { name: 'More questions' }).click();
		await link('What does it cost?').click();
		resolve(answered());
		await expect.element(link('What does it cost?')).toBeVisible();
		expect(send).toHaveBeenCalledOnce();
	});

	it('leaves a press for a new tab to the browser', async () => {
		const send = await mount();
		for (const key of ['ctrlKey', 'metaKey', 'shiftKey']) {
			let isLeft = false;
			// The test page can't be navigated away, so the browser's part ends here.
			addEventListener('click', (event) => {
				isLeft = !event.defaultPrevented;
				event.preventDefault();
			}, { once: true });
			link('What does it cost?').element().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, [key]: true }));
			expect(isLeft).toBe(true);
		}
		expect(send).not.toHaveBeenCalled();
	});

	it('shows a saved answer at once, and keeps the record for a follow-up', async () => {
		history.replaceState(history.state, '', '#visits');
		const { promise, resolve } = Promise.withResolvers<Response>();
		const saved = [{ name: 'saved-visits', question: 'Can clients book?', answer: 'No, a client asks.', pages: [pricing] }];
		const send = vi.fn().mockReturnValueOnce(promise).mockResolvedValueOnce(answered('Two.'));
		await render(Ask, { copy: { ...copy, saved }, send });
		await expect.element(testPage.getByText('No, a client asks.', { exact: true })).toBeVisible();
		await expect.element(link('Pricing')).toHaveAttribute('href', '/pricing');
		await expect.element(status).toHaveTextContent('Answer ready. No, a client asks.');
		expect(bodyOf(send, 0)).toEqual({ pressed: 'visits', earlier: [], website: '' });
		resolve(answered('No, a client asks.', 'saved-id'));
		await promise;
		await new Promise((done) => {
			setTimeout(done, 0);
		});
		await type('And then?');
		await expect.element(testPage.getByText('Two.', { exact: true })).toBeVisible();
		expect(bodyOf(send, 1)['earlier']).toEqual(['saved-id']);
	});

	it('lets a saved answer stand when its record is refused, and knows its words when typed', async () => {
		const saved = [{ name: 'saved-visits', question: 'Can clients book?', answer: 'No, a client asks.', pages: [pricing] }];
		const send = vi.fn().mockResolvedValueOnce(answer({ reason: 'hour' }, 429));
		await render(Ask, { copy: { ...copy, saved }, send });
		await type('can clients book');
		await expect.element(testPage.getByText('No, a client asks.', { exact: true })).toBeVisible();
		await expect.element(box).toBeVisible();
		expect(bodyOf(send, 0)['pressed']).toBe('visits');
	});
});
