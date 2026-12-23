/*
 * #3470: one clearinghouse task the person it is on works: the
 * instructions, the form, the signed PDF's upload, and the move to someone
 * else an Owner or Admin may make.
 */
// jscpd:ignore-start -- the route spec header and setup every route spec repeats over its own fixture
import { defined } from '#testing/defined.js';
import { sentJson } from '#testing/sentRequests.js';
import { page as testPage } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { jsonResponse } from '#lib/testResponse.js';
import Page from './+page.svelte';
import { toPageState } from '../../../../routeFixture.js';
import { asAssignedDoula, blocked, done, fixture, instructionsOnly, mixed, roster, staffPath, task, taskPath } from './page.fixture.js';
import '#lib/styles/app.css';
import { pageState} from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

beforeEach(() => {
	apiFetchWithSession.mockReset();
	Object.assign(pageState, toPageState(fixture));
});

async function setup(loaded: Response = jsonResponse(task), hasRoster = true) {
	apiFetchWithSession.mockImplementation(async (path: string) => (path === staffPath ? jsonResponse(roster) : undefined));
	apiFetchWithSession.mockResolvedValueOnce(loaded);
	await render(Page, {});
	await expect.element(testPage.getByText('What the clearinghouse asks')).toBeVisible();
	// The roster is read after the task, so a later queued answer must wait for it.
	if (hasRoster) {
		await vi.waitFor(() => testPage.getByLabelText('Assigned to', { exact: true }).element());
	}
}

function pdf(name = 'signed.pdf', type = 'application/pdf', bytes = 4): File {
	return new File([new Uint8Array(bytes)], name, { type });
}

function choose(file: File) {
	const input = document.querySelector<HTMLInputElement>('input[type="file"]');
	if (!input) throw new Error('no file input');
	const transfer = new DataTransfer();
	transfer.items.add(file);
	input.files = transfer.files;
	input.dispatchEvent(new Event('change', { bubbles: true }));
}
// jscpd:ignore-end

const send = () => testPage.getByRole('button', { name: 'Send signed form' }).click();

describe('the enrollment task screen', () => {
	it('shows the clearinghouse’s instructions and every link under its own label', async () => {
		await setup();

		await expect.element(testPage.getByText(/have the billing provider sign and date every page/)).toBeVisible();
		const [portal, , form] = task.links;
		await expect
			.element(testPage.getByRole('link', { name: `${defined(portal).label} (opens in new tab)` }))
			.toHaveAttribute('href', defined(portal).url);
		await expect.element(testPage.getByRole('button', { name: `Download ${defined(form).label}` })).toBeVisible();
		await expect.element(testPage.getByText('Bartholomew Featherstonehaugh-Cholmondeley').first()).toBeVisible();
		expect(apiFetchWithSession).toHaveBeenCalledWith(taskPath);
	});

	it('sends the signed PDF as a file field and says the task is done', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(done));

		choose(pdf());
		await send();

		await expect.element(testPage.getByText('The signed form was sent. This task is done.')).toBeVisible();
		const [path, init] = apiFetchWithSession.mock.calls.find(([, call]) => call?.method === 'POST')!;
		expect(path).toBe(`${taskPath}/completion`);
		expect((defined(init).body as FormData).get('file')).toBeInstanceOf(File);
		await expect.element(testPage.getByText('This task is done.', { exact: true })).toBeVisible();
	});

	it('sends a text answer with the PDF, and asks for whichever is missing at its own field', async () => {
		await setup(jsonResponse(mixed));

		await send();
		await expect.element(testPage.getByRole('link', { name: /Enter Medicaid Provider Identifier/ })).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Select the signed PDF' })).toBeVisible();

		await testPage.getByLabelText(/Medicaid Provider Identifier/).fill('ABCD12');
		choose(pdf());
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(done));
		await send();

		await expect.element(testPage.getByText('The signed form was sent. This task is done.')).toBeVisible();
		const [, init] = apiFetchWithSession.mock.calls.find(([, call]) => call?.method === 'POST')!;
		const body = defined(init).body as FormData;
		expect(body.get('answer.MEDICAID_ID')).toBe('ABCD12');
		expect(body.get('file')).toBeInstanceOf(File);
	});

	it('marks a task with only instructions done, with nothing to upload', async () => {
		await setup(jsonResponse(instructionsOnly));
		expect(testPage.getByLabelText('Signed PDF').elements()).toHaveLength(0);
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ ...instructionsOnly, isComplete: true, uploadedBy: task.assignedTo, completedAt: '2027-01-07T16:30:00Z' })
		);

		await testPage.getByRole('button', { name: 'Mark as done' }).click();

		await expect.element(testPage.getByText('This task was sent to the clearinghouse.')).toBeVisible();
		await expect.element(testPage.getByText(/^By Bartholomew Featherstonehaugh-Cholmondeley, Jan 7, 2027/)).toBeVisible();
	});

	it('names the button for a task that asks only for text', async () => {
		await setup(jsonResponse({ ...mixed, questions: mixed.questions.slice(0, 1), asksForDocument: false }));

		await expect.element(testPage.getByRole('button', { name: 'Send to the clearinghouse' })).toBeVisible();
	});

	it('says a task it cannot complete is blocked, and offers support and nothing to send', async () => {
		await setup(jsonResponse(blocked));

		await expect.element(testPage.getByText('DoulaCloud cannot complete this task')).toBeVisible();
		await expect
			.element(testPage.getByRole('link', { name: 'Contact DoulaCloud support (opens in new tab)' }))
			.toHaveAttribute('href', 'https://doula.cloud/support');
		expect(testPage.getByLabelText('Signed PDF').elements()).toHaveLength(0);
		expect(testPage.getByRole('button', { name: /^(Send|Mark)/ }).elements()).toHaveLength(0);
	});

	it('downloads the document whose button was pressed, and says when it could not', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(new Response(new Blob(['%PDF-1.4'], { type: 'application/pdf' })));
		const button = testPage.getByRole('button', { name: 'Download W-9 Template' });
		await button.click();
		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledWith(`${taskPath}/documents/doc-2`));

		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ code: 'BAD_GATEWAY', message: 'DoulaCloud could not get this document from the clearinghouse' }, 502)
		);
		await button.click();
		await expect.element(testPage.getByText('DoulaCloud could not get this document from the clearinghouse')).toBeVisible();
	});

	it('refuses what is not a PDF, an empty file and a file over 10MB before sending', async () => {
		await setup();

		await send();
		await expect.element(testPage.getByText('Select the signed PDF').first()).toBeVisible();

		choose(pdf('photo.png', 'image/png'));
		await send();
		await expect.element(testPage.getByText('The selected file must be a PDF').first()).toBeVisible();

		choose(pdf('signed.pdf', 'application/pdf', 0));
		await send();
		await expect.element(testPage.getByText('The selected file is empty').first()).toBeVisible();

		const big = new File([], 'big.pdf', { type: 'application/pdf' });
		Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });
		choose(big);
		await send();
		await expect.element(testPage.getByText('The selected file must be smaller than 10MB').first()).toBeVisible();

		expect(apiFetchWithSession.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
	});

	it('reads a file the browser reports no type for by its .pdf name', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(jsonResponse(done));

		choose(pdf('signed.PDF', ''));
		await send();

		await expect.element(testPage.getByText('The signed form was sent. This task is done.')).toBeVisible();
	});

	it('shows the server’s refusal', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ code: 'INTERNAL', message: 'DoulaCloud could not send this to the clearinghouse. Try again in a few minutes' }, 502)
		);

		choose(pdf());
		await send();

		await expect.element(testPage.getByText(/Try again in a few minutes/).first()).toBeVisible();
	});

	it('lets an Owner move the task to someone else', async () => {
		await setup();
		apiFetchWithSession.mockResolvedValueOnce(
			jsonResponse({ ...task, assignedTo: { staffId: 'staff-1', name: 'Anne-Marie Ochieng-Whitfield' } })
		);

		await testPage.getByLabelText('Assigned to', { exact: true }).selectOptions('staff-1');
		await testPage.getByRole('button', { name: 'Move this task' }).click();

		await expect.element(testPage.getByText('The task is now on Anne-Marie Ochieng-Whitfield.')).toBeVisible();
		const [path, init] = apiFetchWithSession.mock.calls.find(([, call]) => call?.method === 'PUT')!;
		expect(path).toBe(`${taskPath}/assignee`);
		expect(sentJson(init)).toEqual({ staffId: 'staff-1' });
	});

	it('draws no way to move the task for the doula it is on', async () => {
		Object.assign(pageState, toPageState({ ...fixture, ...asAssignedDoula }));
		await setup(jsonResponse(task), false);

		await expect.element(testPage.getByRole('button', { name: 'Send signed form' })).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Move this task' }).elements()).toHaveLength(0);
	});

	it('shows a done task with its signed copy and no upload', async () => {
		await setup(jsonResponse(done), false);

		await expect.element(testPage.getByText(/enrollment-agreement-signed-by-the-billing-provider/)).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Send signed form' }).elements()).toHaveLength(0);
	});
});
