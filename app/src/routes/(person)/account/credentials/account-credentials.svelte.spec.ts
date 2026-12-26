// jscpd:ignore-start -- the import block every account question spec opens with
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import type { OwnNpiCheck } from '#lib/ownNpiCheck.js';
import { jsonResponse } from '#lib/testResponse.js';
import { loadAccountSession, resetAccountSession } from '../../session.svelte.js';
import { session } from '../page.fixture.js';
import Page from './+page.svelte';
import { apiFetchWithSession } from '#testing/apiMock.js';
// jscpd:ignore-end

/*
 * Entering her own NPI and certification (#3389): the Change on either
 * of their rows on Your account. A save goes back to the summary and says
 * what it saved there.
 */
// jscpd:ignore-start -- the imports and module mocks the account question specs repeat: vi.mock is hoisted per file, so it cannot be shared
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const gotoWithOutcome = vi.hoisted(() => vi.fn());
vi.mock('#lib/outcome.js', () => ({ gotoWithOutcome, takeOutcome: vi.fn() }));

interface SetupOptions {
	sessionResponse?: Response;
	saveResponse?: Response;
	checkResponse?: Response;
}
// jscpd:ignore-end

const npiCheck: OwnNpiCheck = {
	id: 'check-1',
	npi: '1234567893',
	name: 'Maya Chen',
	status: 'active',
	nameDiffers: true,
	kindDiffers: true,
	registryName: 'ROOTED BIRTH LLC',
	registryKind: 'NPI-2'
};

const held = () =>
	jsonResponse({ code: 'failed_precondition', message: "The NPI Registry's entry for this NPI differs from yours" }, 409);

async function setup({
	sessionResponse = jsonResponse(session),
	saveResponse = jsonResponse({ npi: '1234567893', certification: 'CD(DONA)' }),
	checkResponse = jsonResponse(npiCheck)
}: SetupOptions = {}) {
	apiFetchWithSession.mockImplementation((path: string) => {
		if (path === '/api/staff/session') return Promise.resolve(sessionResponse);
		return Promise.resolve(path === '/api/staff/npi-check' ? checkResponse : saveResponse);
	});
	await render(Page, {});
}

beforeEach(() => {
	apiFetchWithSession.mockReset();
	gotoWithOutcome.mockReset();
	resetAccountSession();
});

const npi = () => testPage.getByLabelText('NPI');
const certification = () => testPage.getByLabelText('Certification');
const saveButton = () => testPage.getByRole('button', { name: 'Save' });

describe('the NPI and certification question', () => {
	it('asks the question as the page heading, with a way back, and says what no NPI means', async () => {
		await setup();

		await expect
			.element(testPage.getByRole('heading', { level: 1, name: 'What are your NPI and certification?' }))
			.toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Cancel' })).toHaveAttribute('href', '/account');
		await expect
			.element(testPage.getByText('Without an NPI, an insurer is likely to refuse a Superbill.'))
			.toBeVisible();
	});

	it('shows what she has now', async () => {
		await setup();

		await expect.element(npi()).toHaveValue(session.npi);
		await expect.element(certification()).toHaveValue(session.certification);
	});

	it('keeps what she has typed when the read lands after it', async () => {
		const read = Promise.withResolvers<Response>();
		apiFetchWithSession.mockReturnValue(read.promise);
		await render(Page, {});

		await npi().fill('1245319599');
		read.resolve(jsonResponse(session));
		await loadAccountSession();

		await expect.element(npi()).toHaveValue('1245319599');
		await expect.element(certification()).toHaveValue('');
	});

	it('fills nothing when the read fails', async () => {
		await setup({ sessionResponse: jsonResponse('No account at a Practice matches this sign-in', 404) });

		await expect.element(npi()).toHaveValue('');
	});

	it('sends both fields and goes back to the summary saying what was saved', async () => {
		await setup();

		await npi().fill('1234567893');
		await certification().fill('CD(DONA)');
		await saveButton().click();

		expect(apiFetchWithSession).toHaveBeenCalledWith('/api/staff/credentials', {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ npi: '1234567893', certification: 'CD(DONA)' })
		});
		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalledWith('/account', 'Your NPI is 1234567893.'));
	});

	it('says so when the NPI was cleared', async () => {
		await setup({ saveResponse: jsonResponse({ npi: '', certification: '' }) });

		await saveButton().click();

		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalledWith('/account', "Your NPI isn't given."));
	});

	it('shows an entry that differs beside her own name, and saves once she goes on with it', async () => {
		await setup({ saveResponse: held() });
		await npi().fill('1234567893');
		await saveButton().click();

		const notice = testPage.getByRole('status').filter({ hasText: 'NPI listed under another name, for an organization' });
		await expect.element(notice).toHaveFocus();
		await expect.element(notice).toHaveTextContent(/ROOTED BIRTH LLC.*Maya Chen.*Organization/);
		expect(gotoWithOutcome).not.toHaveBeenCalled();

		apiFetchWithSession.mockResolvedValue(jsonResponse({ npi: '1234567893', certification: '', npiStatus: 'active' }));
		await testPage.getByRole('button', { name: 'Go on with this NPI' }).click();

		await vi.waitFor(() => expect(gotoWithOutcome).toHaveBeenCalledWith('/account', 'Your NPI is 1234567893.'));
		expect(apiFetchWithSession).toHaveBeenLastCalledWith(
			'/api/staff/credentials',
			expect.objectContaining({
				body: JSON.stringify({ npi: '1234567893', certification: session.certification, goOnWithNpiCheckId: 'check-1' })
			})
		);
	});

	it('takes the entry away once she types another NPI', async () => {
		await setup({ saveResponse: held() });
		await saveButton().click();
		const goOn = testPage.getByRole('button', { name: 'Go on with this NPI' });
		await expect.element(goOn).toBeVisible();

		await npi().fill('1245319599');

		await expect.element(goOn).not.toBeInTheDocument();
	});

	it('says what the save was refused for when the entry cannot be read', async () => {
		await setup({ saveResponse: held(), checkResponse: jsonResponse({ code: 'not_found', message: 'x' }, 404) });

		await saveButton().click();

		await expect
			.element(testPage.getByText("The NPI Registry's entry for this NPI differs from yours").first())
			.toBeVisible();
	});

	it("shows the server's refusal on the NPI field and stays", async () => {
		await setup({
			saveResponse: jsonResponse(
				{ code: 'invalid_argument', message: 'x', details: { npi: 'Check each digit of your NPI and try again' } },
				400
			)
		});

		await saveButton().click();

		await expect
			.element(testPage.getByText('Check each digit of your NPI and try again').first())
			.toBeVisible();
		expect(gotoWithOutcome).not.toHaveBeenCalled();
	});
});
