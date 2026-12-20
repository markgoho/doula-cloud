import { page as testPage } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import RequestForm from './RequestForm.svelte';

function answer(status: number, body?: unknown, headers?: HeadersInit): Response {
	return new Response(body === undefined ? 'not json' : JSON.stringify(body), { status, headers });
}

async function fillIn() {
	await testPage.getByLabelText('Your name').fill('Dana Reyes');
	await testPage.getByLabelText('Email address').fill('dana@example.com');
	await testPage.getByLabelText('Phone number (optional)').fill('585 555 0100');
	await testPage.getByLabelText('Message (optional)').fill('Due in March.');
}

async function mount(send: typeof fetch, navigate = vi.fn()) {
	await render(RequestForm, { slug: 'river-birth', name: 'River Birth', send, navigate });
	return navigate;
}

describe('the request form (#3178)', () => {
	it('is a plain post to the endpoint the rewrite carries, so it works with JavaScript off', async () => {
		await mount(vi.fn());
		const form = testPage.getByRole('button', { name: 'Send request' }).element().closest('form');
		expect(form?.getAttribute('method')).toBe('post');
		expect(form?.getAttribute('action')).toBe('/api/public/practices/river-birth/consultation-requests');
	});

	it('asks for a name and an email address, and offers a phone number and a message', async () => {
		await mount(vi.fn());
		const name = testPage.getByLabelText('Your name');
		await expect.element(name).toHaveAttribute('autocomplete', 'name');
		await expect.element(name).toBeRequired();
		await expect.element(name).toHaveAttribute('maxlength', '100');

		const email = testPage.getByLabelText('Email address');
		await expect.element(email).toHaveAttribute('type', 'email');
		await expect.element(email).toBeRequired();
		await expect.element(email).toHaveAttribute('maxlength', '254');

		const phone = testPage.getByLabelText('Phone number (optional)');
		await expect.element(phone).toHaveAttribute('type', 'tel');
		await expect.element(phone).not.toBeRequired();
		await expect.element(phone).toHaveAttribute('maxlength', '30');

		const message = testPage.getByLabelText('Message (optional)');
		await expect.element(message).not.toBeRequired();
		await expect.element(message).toHaveAttribute('maxlength', '1000');
		expect(message.element().getAttribute('placeholder')).toBeNull();
	});

	it('has no due date field', async () => {
		await mount(vi.fn());
		expect(document.body.textContent).not.toMatch(/due date/i);
		expect(document.querySelector('input[type="date"]')).toBeNull();
	});

	it('gives the message its hint, joined to it for a screen reader', async () => {
		await mount(vi.fn());
		const hint = testPage.getByText(
			"You could say what support you're looking for and when your baby is due or was born. Don't include medical details."
		);
		await expect.element(hint).toBeVisible();
		await expect
			.element(testPage.getByLabelText('Message (optional)'))
			.toHaveAttribute('aria-describedby', 'request-message-hint');
	});

	it('hides the honeypot from the eye and the tab order, and tells a screen reader to leave it empty', async () => {
		await mount(vi.fn());
		const field = testPage.getByLabelText('Leave this empty');
		await expect.element(field).toHaveAttribute('name', 'website');
		await expect.element(field).toHaveAttribute('tabindex', '-1');
		await expect.element(field).toHaveAttribute('autocomplete', 'off');
		expect(field.element().closest('.visually-hidden')).not.toBeNull();
		expect(field.element().closest('[aria-hidden]')).toBeNull();
	});

	it('says whose request it is and what DoulaCloud does with it, above the button, with a link to the policy', async () => {
		await mount(vi.fn());
		await expect
			.element(
				testPage.getByText(
					"Your request goes to River Birth. DoulaCloud is the software the practice uses and stores the request for the practice. DoulaCloud doesn't sell it or use it to advertise to you.",
					{ exact: false }
				)
			)
			.toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
		const text = testPage.getByText('Your request goes to', { exact: false }).element();
		const button = testPage.getByRole('button', { name: 'Send request' }).element();
		expect(text.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('takes over validation once its script has run, and leaves it to the browser until then', async () => {
		await mount(vi.fn());
		await vi.waitFor(() => {
			expect(document.querySelector('form')?.noValidate).toBe(true);
		});
	});

	it('posts the fields as JSON and moves on to the sent page', async () => {
		const send = vi.fn().mockResolvedValue(answer(200, { received: true }));
		const navigate = await mount(send);
		await fillIn();
		await testPage.getByRole('button', { name: 'Send request' }).click();

		await vi.waitFor(() => {
			expect(navigate).toHaveBeenCalledWith('/p/river-birth/request/sent');
		});
		expect(send).toHaveBeenCalledOnce();
		const [url, init] = send.mock.calls[0] as [string, RequestInit];
		expect(url).toBe('/api/public/practices/river-birth/consultation-requests');
		expect(init.method).toBe('POST');
		expect(new Headers(init.headers).get('content-type')).toBe('application/json');
		expect(JSON.parse(init.body as string)).toEqual({
			name: 'Dana Reyes',
			email: 'dana@example.com',
			phone: '585 555 0100',
			message: 'Due in March.',
			website: ''
		});
	});

	it('shows the error summary and each field message, and moves focus to the summary', async () => {
		const send = vi.fn().mockResolvedValue(
			answer(422, {
				code: 'INVALID_ARGUMENT',
				message: 'There is a problem with your request',
				details: {
					name: 'Enter your name',
					email: 'Enter an email address in the right format, like name@example.com'
				}
			})
		);
		const navigate = await mount(send);
		await testPage.getByLabelText('Email address').fill('dana');
		await testPage.getByRole('button', { name: 'Send request' }).click();

		await expect.element(testPage.getByRole('heading', { level: 2, name: 'There is a problem' })).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Enter your name' }))
			.toHaveAttribute('href', '#request-name');
		await expect
			.element(testPage.getByRole('link', { name: 'Enter an email address in the right format, like name@example.com' }))
			.toHaveAttribute('href', '#request-email');
		await vi.waitFor(() => {
			expect(document.activeElement?.classList.contains('summary')).toBe(true);
		});

		const name = testPage.getByLabelText('Your name');
		await expect.element(name).toHaveAttribute('aria-invalid', 'true');
		await expect.element(name).toHaveAttribute('aria-describedby', 'request-name-error');
		await expect.element(testPage.getByText('Enter your name', { exact: true }).first()).toBeVisible();
		await expect.element(testPage.getByLabelText('Phone number (optional)')).toHaveAttribute('aria-invalid', 'false');
		expect(navigate).not.toHaveBeenCalled();
	});

	it('marks the phone and message fields refused, and keeps the hint on the message', async () => {
		const send = vi.fn().mockResolvedValue(
			answer(422, {
				details: { phone: 'Your phone number must be 30 characters or fewer', message: 'Your message must be 1,000 characters or fewer' }
			})
		);
		await mount(send);
		await fillIn();
		await testPage.getByRole('button', { name: 'Send request' }).click();

		await expect
			.element(testPage.getByLabelText('Phone number (optional)'))
			.toHaveAttribute('aria-describedby', 'request-phone-error');
		await expect
			.element(testPage.getByLabelText('Message (optional)'))
			.toHaveAttribute('aria-describedby', 'request-message-hint request-message-error');
	});

	it('clears the summary when the next post is accepted', async () => {
		const send = vi
			.fn()
			.mockResolvedValueOnce(answer(422, { details: { name: 'Enter your name' } }))
			.mockResolvedValueOnce(answer(200, { received: true }));
		const navigate = await mount(send);
		await testPage.getByRole('button', { name: 'Send request' }).click();
		await expect.element(testPage.getByRole('heading', { name: 'There is a problem' })).toBeVisible();

		await testPage.getByLabelText('Your name').fill('Dana');
		await testPage.getByRole('button', { name: 'Send request' }).click();
		await vi.waitFor(() => {
			expect(navigate).toHaveBeenCalledWith('/p/river-birth/request/sent');
		});
		expect(document.body.textContent).not.toContain('There is a problem');
	});

	it.each([
		[404, '/request/closed'],
		[400, '/request/not-sent'],
		[413, '/request/not-sent'],
		[429, '/request/try-later'],
		[500, '/request/try-later']
	])('goes where the 303 would for a %i', async (status, path) => {
		const navigate = await mount(vi.fn().mockResolvedValue(answer(status, { code: 'X', message: 'x' })));
		await testPage.getByRole('button', { name: 'Send request' }).click();
		await vi.waitFor(() => {
			expect(navigate).toHaveBeenCalledWith(path);
		});
	});

	it('reads an answer that is not JSON as a failure of ours', async () => {
		const navigate = await mount(vi.fn().mockResolvedValue(answer(502)));
		await testPage.getByRole('button', { name: 'Send request' }).click();
		await vi.waitFor(() => {
			expect(navigate).toHaveBeenCalledWith('/request/try-later');
		});
	});

	it('says to try later when the network fails', async () => {
		const navigate = await mount(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
		await testPage.getByRole('button', { name: 'Send request' }).click();
		await vi.waitFor(() => {
			expect(navigate).toHaveBeenCalledWith('/request/try-later');
		});
	});

	it('sends a request once when the button is pressed twice', async () => {
		const { promise, resolve: release } = Promise.withResolvers<Response>();
		const send = vi.fn().mockReturnValue(promise);
		const navigate = await mount(send);
		const button = testPage.getByRole('button', { name: 'Send request' });
		const form = button.element().closest('form') as HTMLFormElement;
		form.requestSubmit();
		form.requestSubmit();
		await expect.element(button).toBeDisabled();
		release(answer(200, { received: true }));
		await vi.waitFor(() => {
			expect(navigate).toHaveBeenCalledOnce();
		});
		expect(send).toHaveBeenCalledOnce();
	});

	it('uses the browser fetch when no network is given', async () => {
		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(answer(404, { code: 'NOT_FOUND', message: 'x' }));
		const navigate = vi.fn();
		await render(RequestForm, { slug: 'river-birth', name: 'River Birth', navigate });
		await testPage.getByRole('button', { name: 'Send request' }).click();
		await vi.waitFor(() => {
			expect(navigate).toHaveBeenCalledWith('/request/closed');
		});
		expect(fetchSpy).toHaveBeenCalledOnce();
		fetchSpy.mockRestore();
	});
});
