import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { CONNECTION_PROBLEM } from '#lib/formErrors.js';
import { forgetSignal, noteNoSignal } from '#lib/signalState.svelte.js';
import '#lib/styles/app.css';
import { inReaderZone } from '#lib/testZone.js';
import { jsonResponse } from '#lib/testResponse.js';
import { apiFetchWithSession } from '#testing/apiMock.js';
import { pageState } from '#testing/routePage.js';
import { sentJson, sentRequests } from '#testing/sentRequests.js';
import { toApiResponder, toPageState } from '../../../../../routeFixture.js';
import HandoffScreen from './HandoffScreen.svelte';
import { engagement, fixture, lastVisit, notes, visits } from './page.fixture.js';

vi.mock('$app/state', () => import('#testing/routePage.js'));
vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));
Object.assign(pageState, toPageState(fixture));
inReaderZone('America/New_York');

type Answer = (init: RequestInit | undefined) => Response | Promise<Response>;
const refused = () => new Response('internal error', { status: 500 });
const lost = () => Promise.reject(new TypeError('Failed to fetch'));

async function setup({ data = {}, answers = {} }: { data?: Partial<typeof engagement>; answers?: Record<string, Answer> } = {}) {
	const respond = toApiResponder(fixture);
	apiFetchWithSession.mockReset();
	apiFetchWithSession.mockImplementation((path, init) => {
		const own = Object.entries(answers).find(([end]) => path.includes(end));
		return own ? own[1](init) : respond(path);
	});
	await render(HandoffScreen, { data: { ...engagement, ...data } });
}

const heading = (name: string) => page.getByRole('heading', { name, exact: true });
const asked = () => sentRequests(apiFetchWithSession).map(([path]) => path);

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-10T08:00:00Z') });
});

afterEach(() => {
	vi.useRealTimers();
});

describe('the handoff view', () => {
	it('puts the due date, the call, the latest note and who is on call first', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Handoff for Anne-Marie Ochieng-Whitfield' })).toBeVisible();
		await expect.element(page.getByText('37 weeks, due Mar 1')).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Call Anne-Marie, (585) 555-0142' })).toHaveAttribute('href', 'tel:+15855550142');
		await expect.element(page.getByText('Tonight: Persephone Abernathy-Castellanos')).toBeVisible();
		await expect.element(heading('2 new messages')).toBeVisible();
		await expect.element(page.getByText('hospital-registration-and-insurance-forms-signed-2027-02-10.pdf')).toBeVisible();
		await expect.element(page.getByText(/^Walked the way to the hospital entrance/)).toBeVisible();
		await expect.element(heading('Birth Plan')).toBeVisible();
		await expect.element(heading('Care Plan')).toBeVisible();
		await expect.element(page.getByText('Her partner, for the whole labor').first()).toBeVisible();
		expect(page.getByText(/answered/).elements()).toHaveLength(0);
		expect(page.getByRole('heading', { level: 2 }).elements().map((each) => each.textContent.trim())).toEqual(
			['Handoff notes', 'On call', 'Practice questions', '2 new messages', 'Last Visit', 'Birth Plan', 'Care Plan']
		);
	});

	it("shows the Practice's own questions that have an answer, such as allergies (#4902)", async () => {
		await setup();

		await expect.element(heading('Practice questions')).toBeVisible();
		await expect.element(page.getByText('Penicillin and latex. Two cats.')).toBeVisible();
		expect(page.getByText('Stairs').elements()).toHaveLength(0);
		expect(page.getByText('At home', { exact: true }).elements()).toHaveLength(0);
	});

	it('names the Doula on postpartum care, which has no on-call days', async () => {
		await setup({
			data: { doulas: [{ staffId: 'staff-2', name: 'Persephone Abernathy-Castellanos', openVisits: 1 }] },
			answers: { '/on-call': () => jsonResponse({ doulas: [], gaps: [] }) }
		});

		await expect.element(heading('Doula')).toBeVisible();
		await expect.element(page.getByText('Persephone Abernathy-Castellanos', { exact: true }).first()).toBeVisible();
		expect(page.getByText('No Doula').elements()).toHaveLength(0);
	});

	it('leaves out each fact that does not exist, and asks for none it is told is not there', async () => {
		await setup({
			data: { dueDate: undefined, hasVisits: false, hasMessages: false, hasBirthPlan: false, hasCarePlan: false },
			answers: {
				'/on-call': () => jsonResponse({ doulas: [], gaps: [] }),
				'/clients/': () => jsonResponse({ clientId: 'client-1' }),
				'/handoff-notes': () => jsonResponse({ items: [], hasMore: false })
			}
		});

		await expect.element(page.getByText('No notes')).toBeVisible();
		await expect.element(heading('On call')).not.toBeInTheDocument();
		expect(page.getByRole('heading', { level: 2 }).elements()).toHaveLength(1);
		expect(page.getByRole('link', { name: /^Call/ }).elements()).toHaveLength(0);
		expect(asked()).toHaveLength(3);
	});

	it('leaves out a last Visit with no note and Messages already answered', async () => {
		await setup({
			answers: {
				'/visits': () => jsonResponse({ ...visits, last: { ...lastVisit, notes: undefined } }),
				'/messages': () => jsonResponse({ items: [], hasMore: false }),
				'/plans/': () => new Response('none', { status: 404 })
			}
		});

		await expect.element(heading('Last Visit')).not.toBeInTheDocument();
		await expect.element(heading('New messages')).not.toBeInTheDocument();
		await expect.element(heading('Birth Plan')).not.toBeInTheDocument();
		await expect.element(heading('Care Plan')).not.toBeInTheDocument();
	});

	it('shows no due date, no time since birth and no Birth Plan after a loss', async () => {
		await setup({ data: { birthOutcome: 'loss', pregnancyEndedOn: '2027-02-02', offersBirthPlan: false } });

		await expect.element(page.getByText('Pregnancy ended Feb 2')).toBeVisible();
		expect(page.getByText(/due|postpartum|^Born/).elements()).toHaveLength(0);
		expect(heading('Birth Plan').elements()).toHaveLength(0);
		expect(asked().some((path) => path.includes('birth_plan'))).toBe(false);
	});

	it('reads no contact details and offers no note for an erased Client', async () => {
		await setup({ data: { clientStanding: 'erased' } });

		await expect.element(page.getByText(/^Room 4/)).toBeVisible();
		expect(page.getByRole('button', { name: 'Add a note' }).elements()).toHaveLength(0);
		expect(asked().some((path) => path.includes('/clients/'))).toBe(false);
	});

	it('says the connection was lost where a read did not reach the service (#1937)', async () => {
		noteNoSignal();
		await setup({ answers: { '/clients/': refused, '/on-call': refused } });

		await expect.element(page.getByText(CONNECTION_PROBLEM).nth(1)).toBeVisible();
		expect(page.getByText("We couldn't load").elements()).toHaveLength(0);
		forgetSignal();
	});

	it('keeps every other fact when one read isDown, and reads that one again', async () => {
		let isDown = true;
		const once = (end: string): Answer => () => (isDown ? refused() : toApiResponder(fixture)(end));
		await setup({
			answers: {
				'/on-call': once('/on-call'),
				'/clients/': once('/clients/client-1'),
				'/visits': once('/visits'),
				'/messages': once('/messages'),
				'/plans/birth_plan': once('/plans/birth_plan'),
				'/plans/care_plan': once('/plans/care_plan')
			}
		});

		await expect.element(page.getByText(/^Room 4/)).toBeVisible();
		await expect.element(page.getByText("We couldn't load the phone number.")).toBeVisible();
		isDown = false;
		for (const title of ['phone number', 'On call', 'New messages', 'Last Visit', 'Birth Plan', 'Care Plan']) {
			await page.getByRole('button', { name: `Try again: ${title}` }).click();
		}
		await expect.element(page.getByRole('link', { name: /^Call Anne-Marie/ })).toBeVisible();
		await expect.element(page.getByText(/^Tonight:/)).toBeVisible();
		await expect.element(heading('2 new messages')).toBeVisible();
		expect(page.getByRole('button', { name: /^Try again/ }).elements()).toHaveLength(0);
	});
});

const add = () => page.getByRole('button', { name: 'Add a note' });
const field = () => page.getByRole('textbox', { name: 'Add a note' });
const save = () => page.getByRole('button', { name: 'Add note' });

describe('handoff notes', () => {
	it('names the author and time of the latest, and keeps the earlier ones readable', async () => {
		await setup();

		await expect.element(page.getByText('Feb 10, 2027, 3:00am')).toBeVisible();
		await page.getByText('Earlier notes (1)').click();
		await expect.element(page.getByText('Waters broke at 11pm, clear.')).toBeVisible();
		await expect.element(page.getByText('Feb 9, 2027, 11:15pm')).toBeVisible();
	});

	it('reads further back a page at a time, and says when it could not', async () => {
		let hasFailed = false;
		await setup({
			answers: {
				'cursor=c1': () => {
					if (hasFailed) return jsonResponse({ items: [{ ...notes.items[0], id: 'note-0', body: 'The first note' }], hasMore: false });
					hasFailed = true;
					return lost();
				},
				'/handoff-notes': () => jsonResponse({ ...notes, hasMore: true, nextCursor: 'c1' })
			}
		});

		await page.getByText('Earlier notes (1+)').click();
		await page.getByRole('button', { name: 'Show more notes' }).click();
		await expect.element(page.getByText(/connection/)).toBeVisible();
		await page.getByRole('button', { name: 'Show more notes' }).click();
		await expect.element(page.getByText('The first note')).toBeVisible();
	});

	it('reads the notes again after a failure', async () => {
		let isDown = true;
		await setup({ answers: { '/handoff-notes': () => (isDown ? refused() : jsonResponse(notes)) } });

		await expect.element(page.getByText("We couldn't load the handoff notes.")).toBeVisible();
		isDown = false;
		await page.getByRole('button', { name: 'Try again', exact: true }).click();
		await expect.element(page.getByText(/^Room 4/)).toBeVisible();
	});

	it('adds a note, puts it first, and hands focus back', async () => {
		const saved = { ...notes.items[0], id: 'note-3', body: 'Room 6 now' };
		await setup({ answers: { '/handoff-notes': (init) => jsonResponse(init?.method === 'POST' ? saved : notes) } });

		await add().click();
		await expect.element(field()).toHaveFocus();
		await field().fill('Room 6 now');
		await save().click();

		await expect.element(page.getByText('Note added.')).toBeVisible();
		await expect.element(page.getByText('Room 6 now')).toBeVisible();
		await expect.element(page.getByText('Earlier notes (2)')).toBeVisible();
		await expect.element(add()).toHaveFocus();
		const sent = sentRequests(apiFetchWithSession).find(([, init]) => init?.method === 'POST');
		expect(sentJson(sent?.[1])).toEqual({ body: 'Room 6 now' });
	});

	it('refuses an empty note in place, and Cancel puts the form away', async () => {
		await setup();

		await add().click();
		await save().click();
		await expect.element(field()).toHaveAccessibleDescription(/Write something in the note before you save it\./);
		await expect.element(field()).toHaveFocus();
		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(field()).not.toBeInTheDocument();
		await expect.element(add()).toHaveFocus();
	});

	it('keeps what was typed when there is no signal, and says so', async () => {
		await setup({ answers: { '/handoff-notes': (init) => (init?.method === 'POST' ? lost() : jsonResponse(notes)) } });

		await add().click();
		await field().fill('Room 6 now');
		await save().click();
		await expect.element(field()).toHaveAccessibleDescription(/We couldn't reach the service\./);
		await expect.element(field()).toHaveValue('Room 6 now');
	});

	it('sends one note for two presses', async () => {
		await setup({ answers: { '/handoff-notes': (init) => (init?.method === 'POST' ? new Promise<Response>(() => {}) : jsonResponse(notes)) } });

		await add().click();
		await field().fill('Room 6 now');
		const form = field().element().closest('form')!;
		form.requestSubmit();
		form.requestSubmit();
		await vi.waitFor(() => expect(sentRequests(apiFetchWithSession).filter(([, init]) => init?.method === 'POST')).toHaveLength(1));
	});
});
