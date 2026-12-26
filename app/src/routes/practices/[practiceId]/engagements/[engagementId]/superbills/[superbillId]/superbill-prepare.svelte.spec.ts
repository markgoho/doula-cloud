import { SERVICE_PROBLEM } from '#lib/formErrors.js';
import { defined } from '#testing/defined.js';
import { sentJson } from '#testing/sentRequests.js';
import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '#lib/styles/app.css';
import { toApiResponder, toPageState } from '../../../../../../routeFixture.js';
import { jsonResponse } from '#lib/testResponse.js';
import { NO_CONTRACT_PRICE, draft, emptyDraft, fixture, hoursDraft, noLengthDraft, oneVisitDraft, refusedPriceDraft, severalVisitsDraft } from './page.fixture.js';
import type { SuperbillDraft } from '../superbill.js';
import Page from './+page.svelte';
import type { PageProps as PageProperties } from './$types';
import { pageState } from '#testing/routePage.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { question } from '#testing/question.js';

// jscpd:ignore-start -- the route spec's own mocks of the page state, the API and navigation, which a spec file must declare itself
vi.mock('$app/state', () => import('#testing/routePage.js'));
Object.assign(pageState, toPageState(fixture));

const fixtureData = fixture.component.props?.data as PageProperties['data'];

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

const goto = vi.hoisted(() => vi.fn());
vi.mock('$app/navigation', () => ({ goto }));
// jscpd:ignore-end

const NOT_OVER = "This Visit isn't over yet. Remove this line or, if the Visit has ended, add how long it lasted under Visits";

const VISITS = 'Visits not on a line';

const answering = (answer: SuperbillDraft) => () => jsonResponse(answer);

async function setup(respond: (path: string, init?: RequestInit) => Promise<Response> | Response = toApiResponder(fixture)) {
	apiFetchWithSession.mockReset();
	goto.mockReset();
	apiFetchWithSession.mockImplementation(respond);
	await render(Page, { data: fixtureData, params: fixture.params });
}

function savedBody<Line>() {
	const put = apiFetchWithSession.mock.calls.find(([, init]) => init?.method === 'PUT');
	return sentJson(defined(put)[1]) as { lines: Line[]; includeContractPrice: boolean; includeHours: boolean; includeBirthDate: boolean };
}

describe('The Superbill prepare screen (#3392)', () => {
	it('names the Client, links back to the Superbills, and shows each line as a card', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Superbill for Anne-Marie Ochieng-Whitfield' })).toBeVisible();
		await expect
			.element(page.getByRole('link', { name: 'Anne-Marie', exact: true }))
			.toHaveAttribute('href', `/practices/${fixture.params.practiceId}/engagements/${fixture.params.engagementId}#superbills`);
		for (const number of [1, 2, 3]) {
			await expect.element(page.getByRole('region', { name: new RegExp(`^Line ${number}`) })).toBeVisible();
		}
		await expect.element(page.getByText('Paid so far')).toBeVisible();
		await expect.element(page.getByText('On lines')).toBeVisible();
		await expect.element(page.getByText('Left', { exact: true })).toBeVisible();
	});

	it('warns when the lines come to more than has been paid', async () => {
		await setup();

		await expect.element(page.getByText('The lines come to more than has been paid.', { exact: false })).toBeVisible();
	});

	it('saves the lines as typed, charge in cents and blank units left for the server to work out', async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse(draft) : toApiResponder(fixture)(path)));

		await page.getByLabelText('Units').first().clear();
		await page.getByLabelText('Charge').first().fill('50.5');
		await page.getByRole('button', { name: 'Save lines' }).click();

		await expect.element(page.getByText('Lines saved.')).toBeVisible();
		const body = savedBody<{ units?: number; chargeCents: number; procedureCode: string }>();
		expect(body.lines).toHaveLength(3);
		expect(body.lines[0]).toMatchObject({ chargeCents: 5050, procedureCode: 'T1032' });
		expect(body.lines[0]).not.toHaveProperty('units');
	});

	it("leaves the Contract's price off until its box is ticked, and sends the choice with the lines", async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse({ ...draft, includeContractPrice: true }) : toApiResponder(fixture)(path)));

		const box = page.getByRole('checkbox', { name: "Include the Contract price and what isn't paid" });
		await expect.element(box).not.toBeChecked();
		await box.click();
		await page.getByRole('button', { name: 'Save lines' }).click();

		await expect.element(page.getByText('Lines saved.')).toBeVisible();
		expect(savedBody().includeContractPrice).toBe(true);
		await expect.element(box).toBeChecked();
	});

	it('offers no box when there is no price to print', async () => {
		await setup(answering({ ...draft, contractPrice: undefined, contractPriceRefusal: NO_CONTRACT_PRICE }));

		await expect.element(page.getByRole('button', { name: 'Save lines' })).toBeVisible();
		await expect.element(page.getByRole('checkbox', { name: 'Include the Contract price' })).not.toBeInTheDocument();
		await expect.element(page.getByText(NO_CONTRACT_PRICE)).not.toBeInTheDocument();
	});

	it('leaves the hours and the date of the birth off until each is ticked by keyboard, and sends both', async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse(hoursDraft) : toApiResponder(fixture)(path)));

		const hours = page.getByRole('checkbox', { name: 'Include the hours and the Contract rate' });
		const birthDate = page.getByRole('checkbox', { name: 'Include the date of the birth, Mar 3, 2027' });
		await expect.element(hours).not.toBeChecked();
		await expect.element(birthDate).not.toBeChecked();
		(hours.element() as HTMLElement).focus();
		await userEvent.keyboard(' {Tab} ');
		await page.getByRole('button', { name: 'Save lines' }).click();

		await expect.element(page.getByText('Lines saved.')).toBeVisible();
		expect(savedBody()).toMatchObject({ includeHours: true, includeBirthDate: true, includeContractPrice: false });
		await expect.element(hours).toBeChecked();
		await expect.element(birthDate).toBeChecked();
	});

	it('names no rate where the Contract has none, and no birth where none is recorded', async () => {
		await setup(answering({ ...hoursDraft, birthDate: undefined, includeBirthDate: false, hours: { ...hoursDraft.hours, hasRate: false } }));

		await expect.element(page.getByRole('checkbox', { name: 'Include the hours', exact: true })).toBeVisible();
		await expect.element(page.getByText(/birth,/)).not.toBeInTheDocument();
	});

	it('offers neither once no line is postpartum care, and sends neither', async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse(draft) : toApiResponder({ ...fixture, respond: () => jsonResponse(hoursDraft) })(path)));

		for (const index of [0, 1, 2]) await question('Care given', page, index).choose('prenatal');

		await expect.element(page.getByRole('checkbox', { name: /hours|birth/ })).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Save lines' }).click();
		await expect.element(page.getByText('Lines saved.')).toBeVisible();
		expect(savedBody()).toMatchObject({ includeHours: false, includeBirthDate: false });
	});

	it('names each line with no hours, with the way to its Visit, within 320px', async () => {
		await page.viewport(320, 800);
		await setup(answering(noLengthDraft));

		await expect.element(page.getByText('No hours on lines 2, 3')).toBeVisible();
		const second = page.getByRole('region', { name: /^Line 2/ });
		await expect.element(second.getByRole('alert')).toHaveTextContent('No length recorded for this Visit');
		await expect
			.element(second.getByRole('link', { name: 'Open the Visit' }))
			.toHaveAttribute('href', `/practices/${fixture.params.practiceId}/engagements/${fixture.params.engagementId}#visit-visit-2`);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);

		await page.getByRole('checkbox', { name: 'Include the hours and the Contract rate' }).click();
		expect(page.getByRole('alert').elements()).toHaveLength(0);
	});

	it('gives a line that is not from a Visit no Visit to open', async () => {
		await setup();

		await page.getByRole('checkbox', { name: 'Include the hours and the Contract rate' }).click();

		await expect.element(page.getByText('No hours on line 3')).toBeVisible();
		await expect.element(page.getByRole('region', { name: 'Line 3' }).getByRole('alert')).toHaveTextContent('Not from a Visit, so no hours');
		await expect.element(page.getByRole('link', { name: 'Open the Visit' })).not.toBeInTheDocument();
	});

	it('says why a chosen price can no longer be printed, and lets it be taken off', async () => {
		await setup(answering(refusedPriceDraft));

		await expect.element(page.getByRole('alert')).toHaveTextContent(NO_CONTRACT_PRICE);
		await page.getByRole('checkbox', { name: "Include the Contract price and what isn't paid" }).click();
		await page.getByRole('button', { name: 'Save lines' }).click();

		await vi.waitFor(() => expect(savedBody().includeContractPrice).toBe(false));
	});

	it('puts a refused price beside its box', async () => {
		await setup((path, init) =>
			init?.method === 'PUT'
				? jsonResponse({ code: 'FAILED_PRECONDITION', message: NO_CONTRACT_PRICE, details: { includeContractPrice: NO_CONTRACT_PRICE } }, 409)
				: toApiResponder(fixture)(path)
		);

		await page.getByRole('button', { name: 'Save lines' }).click();

		await expect.element(page.getByRole('link', { name: NO_CONTRACT_PRICE })).toHaveAttribute('href', '#contract-price');
	});

	it('saves, then goes on to check the answers', async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse(draft) : toApiResponder(fixture)(path)));

		await page.getByRole('button', { name: 'Save and check your answers' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(expect.stringMatching(/\/superbills\/superbill-1\/check$/)));
	});

	it('stays on the lines when the save is refused', async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse({ code: 'INVALID_ARGUMENT', message: "A line isn't valid." }, 400) : toApiResponder(fixture)(path)));

		await page.getByRole('button', { name: 'Save and check your answers' }).click();

		await expect.element(page.getByRole('alert')).toBeVisible();
		expect(goto).not.toHaveBeenCalled();
	});

	it('asks the date of service in three boxes', async () => {
		await setup();

		await expect.element(page.getByRole('group', { name: 'Date of service' }).first()).toBeVisible();
		await expect.element(page.getByLabelText('Month').first()).toHaveValue('03');
		await expect.element(page.getByLabelText('Day').first()).toHaveValue('02');
		await expect.element(page.getByLabelText('Year').first()).toHaveValue('2027');
	});

	it('offers the doulas the API sends, and no doula, and sends the one chosen', async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse(draft) : toApiResponder(fixture)(path)));

		const third = question('Doula', page, 2);
		await expect.poll(() => third.value()).toBe('');
		await third.choose('staff-2');
		await page.getByRole('button', { name: 'Save lines' }).click();

		await expect.element(page.getByText('Lines saved.')).toBeVisible();
		const body = savedBody<{ staffId?: string }>();
		expect(body.lines.map((line) => line.staffId)).toEqual(['staff-1', 'staff-1', 'staff-2']);
	});

	it('starts a new line from the defaults the API sends', async () => {
		await setup();

		await page.getByRole('button', { name: 'Add a line' }).click();

		const region = page.getByRole('region', { name: /^Line 4/ });
		await expect.element(region.getByLabelText('Procedure code')).toHaveValue('T1032');
		await expect.poll(() => question('Place of service', region).value()).toBe('12');
		await expect.poll(() => question('Diagnosis code', region).value()).toBe('Z32.2');
		await expect.poll(() => question('Doula', region).value()).toBe('');
	});

	it('names a charge that is not an amount beside its field, and sends nothing', async () => {
		await setup();

		await page.getByLabelText('Charge').first().fill('lots');
		await page.getByRole('button', { name: 'Save lines' }).click();

		await expect.element(page.getByRole('alert').filter({ hasText: 'Enter the charge in dollars' }).first()).toBeVisible();
		expect(page.getByRole('link', { name: 'Enter the charge in dollars, like 75.00' }).elements()).toHaveLength(1);
		expect(apiFetchWithSession.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
	});

	it('names a date that is not real beside its boxes', async () => {
		await setup();

		await page.getByLabelText('Month').first().fill('13');
		await page.getByRole('button', { name: 'Save lines' }).click();

		await expect.element(page.getByText('Month must be between 1 and 12', { exact: false }).first()).toBeVisible();
		expect(apiFetchWithSession.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
	});

	it('saves when Enter is pressed in a field', async () => {
		await setup((path, init) => (init?.method === 'PUT' ? jsonResponse(draft) : toApiResponder(fixture)(path)));

		await page.getByLabelText('Minutes').first().click();
		await userEvent.keyboard('{Enter}');

		await expect.element(page.getByText('Lines saved.')).toBeVisible();
	});

	it('shows what the server refused in words', async () => {
		await setup((path, init) =>
			init?.method === 'PUT'
				? jsonResponse({ code: 'INVALID_ARGUMENT', message: "A line isn't valid.", details: { 'lines[0].procedureCode': 'Enter a procedure code of 5 letters or numbers, like T1032' } }, 400)
				: toApiResponder(fixture)(path)
		);

		await page.getByRole('button', { name: 'Save lines' }).click();

		await expect.element(page.getByRole('alert').first()).toHaveTextContent('Enter a procedure code of 5 letters or numbers');
		await expect.element(page.getByRole('link', { name: /Enter a procedure code/ })).toHaveAttribute('href', '#line-0-code');
	});

	it.each([
		["A Visit on these lines isn't over yet.", NOT_OVER],
		['A Visit on these lines is already on another Superbill.', 'This Visit is already on another Superbill']
	])('shows "%s" on the line it is about, within 320px', async (message, detail) => {
		await page.viewport(320, 800);
		await setup((path, init) =>
			init?.method === 'PUT' ? jsonResponse({ code: 'FAILED_PRECONDITION', message, details: { 'lines[1].visitId': detail } }, 409) : toApiResponder(fixture)(path)
		);

		await page.getByRole('button', { name: 'Save lines' }).click();

		const second = page.getByRole('region', { name: 'Line 2' });
		await expect.element(second.getByRole('alert')).toHaveTextContent(detail);
		expect(page.getByRole('region', { name: 'Line 1' }).getByRole('alert').elements()).toHaveLength(0);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
		await page.getByRole('link', { name: detail }).click();
		await expect.element(second).toHaveFocus();
	});

	it('adds a line and removes one', async () => {
		await setup();

		await page.getByRole('button', { name: 'Add a line' }).click();
		await expect.element(page.getByRole('region', { name: /^Line 4/ })).toBeVisible();
		await page.getByRole('button', { name: 'Remove line 4' }).click();
		expect(page.getByRole('region', { name: /^Line 4/ }).elements()).toHaveLength(0);
	});

	it.each([
		['every Visit is on a line', draft],
		['there is no Visit', emptyDraft]
	])('shows nothing extra when %s', async (_, answer) => {
		await setup(answering(answer));

		await expect.element(page.getByRole('button', { name: 'Add a line' })).toBeVisible();
		expect(page.getByRole('heading', { name: VISITS }).elements()).toHaveLength(0);
	});

	it('adds a Visit as its own line, says so with focus on the line, and keeps the other edits', async () => {
		await setup(answering(oneVisitDraft));
		await page.getByLabelText('Charge').first().fill('75.00');

		const add = page.getByRole('button', { name: 'Add, Mar 13, 2027, Postpartum visit, Priya Raman' });
		(add.element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');

		const line = page.getByRole('region', { name: 'Line 4' });
		await expect.element(line.getByRole('status')).toHaveTextContent('Line 4 added from the Visit.');
		await expect.element(line.getByRole('status')).toHaveFocus();
		await expect.element(line.getByLabelText('Day')).toHaveValue('13');
		await expect.poll(() => question('Care given', line).value()).toBe('postpartum');
		await expect.poll(() => question('Diagnosis code', line).value()).toBe('Z39.2');
		await expect.element(line.getByLabelText('Units')).toHaveValue('0');
		await expect.poll(() => question('Doula', line).value()).toBe('staff-2');
		await expect.element(line.getByLabelText('Charge')).toHaveValue('0.00');
		await expect.element(page.getByLabelText('Charge').first()).toHaveValue('75.00');
		expect(page.getByRole('heading', { name: VISITS }).elements()).toHaveLength(0);

		await page.getByRole('button', { name: 'Save lines' }).click();
		await expect.element(page.getByText('Lines saved.')).toBeVisible();
		expect(savedBody<{ visitId?: string }>().lines.map((entry) => entry.visitId)).toEqual(['visit-1', 'visit-2', undefined, 'visit-12']);
		expect(page.getByText('Line 4 added from the Visit.').elements()).toHaveLength(0);
	});

	it('offers a Visit again as soon as its line is removed, before anything is saved', async () => {
		await setup();

		await page.getByRole('button', { name: 'Remove line 2' }).click();
		await page.getByRole('button', { name: /^Add, Mar 3, 2027, Labor and birth support/ }).click();

		const line = page.getByRole('region', { name: 'Line 3' });
		await expect.element(line.getByLabelText('Procedure code')).toHaveValue('T1033');
		await expect.poll(() => question('Place of service', line).value()).toBe('21');
		expect(page.getByRole('heading', { name: VISITS }).elements()).toHaveLength(0);
		expect(apiFetchWithSession.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false);
	});

	it('lists several Visits within 320px and takes them one at a time', async () => {
		await page.viewport(320, 800);
		await setup(answering(severalVisitsDraft));

		await expect.element(page.getByRole('heading', { name: VISITS })).toBeVisible();
		expect(page.getByRole('button', { name: /^Add, / }).elements()).toHaveLength(4);
		expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
		await page.getByRole('button', { name: /^Add, / }).first().click();
		await page.getByRole('button', { name: /^Add, / }).first().click();

		await expect.element(page.getByText('Line 2 added from the Visit.')).toHaveFocus();
		expect(page.getByText('Line 1 added from the Visit.').elements()).toHaveLength(0);
		expect(page.getByRole('button', { name: /^Add, / }).elements()).toHaveLength(2);
	});

	it('moves focus to the line that follows a removed one, then to the words that say there are none', async () => {
		await setup();

		await page.getByRole('button', { name: 'Remove line 3' }).click();
		await expect.element(page.getByRole('region', { name: 'Line 2' })).toHaveFocus();
		await page.getByRole('button', { name: 'Remove line 1' }).click();
		await expect.element(page.getByRole('region', { name: 'Line 1' })).toHaveFocus();
		await page.getByRole('button', { name: 'Remove line 1' }).click();
		await vi.waitFor(() => expect(document.activeElement).toHaveTextContent(/^No lines yet\./));
	});

	it('takes a refusal away with the line it was about', async () => {
		await setup((path, init) =>
			init?.method === 'PUT'
				? jsonResponse({ code: 'FAILED_PRECONDITION', message: "A Visit on these lines isn't over yet.", details: { 'lines[1].visitId': NOT_OVER } }, 409)
				: toApiResponder(fixture)(path)
		);
		await page.getByRole('button', { name: 'Save lines' }).click();
		await expect.element(page.getByRole('region', { name: 'Line 2' }).getByRole('alert')).toBeVisible();

		await page.getByRole('button', { name: 'Remove line 2' }).click();

		expect(page.getByRole('alert').elements()).toHaveLength(0);
	});

	it('deletes the draft after asking, then returns to the Superbills', async () => {
		await setup((path, init) => (init?.method === 'DELETE' ? new Response(undefined, { status: 204 }) : toApiResponder(fixture)(path)));

		await page.getByRole('button', { name: 'Delete this draft' }).click();
		await page.getByRole('button', { name: 'Keep the draft' }).click();
		expect(goto).not.toHaveBeenCalled();
		await page.getByRole('button', { name: 'Delete this draft' }).click();
		await page.getByRole('button', { name: 'Yes, delete this draft' }).click();

		await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(expect.stringContaining('#superbills')));
	});

	it('says why a delete was refused', async () => {
		await setup((path, init) =>
			init?.method === 'DELETE'
				? jsonResponse({ code: 'FAILED_PRECONDITION', message: "This Superbill is no longer a draft, so its lines can't be changed." }, 409)
				: toApiResponder(fixture)(path)
		);

		await page.getByRole('button', { name: 'Delete this draft' }).click();
		await page.getByRole('button', { name: 'Yes, delete this draft' }).click();

		await expect.element(page.getByRole('alert')).toHaveTextContent('no longer a draft');
	});

	it('reports a failed load in words', async () => {
		await setup(() => jsonResponse({ code: 'INTERNAL', message: 'draft read failed' }, 500));

		await expect.element(page.getByRole('alert')).toHaveTextContent(SERVICE_PROBLEM);
	});
});
