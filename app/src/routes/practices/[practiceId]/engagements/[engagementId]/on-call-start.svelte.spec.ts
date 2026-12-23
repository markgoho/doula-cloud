/*
 * When on call starts for one birth (#3942): the rule in force on the
 * section, and the drawer that changes it, with the days that will result.
 */
import { createRawSnippet } from 'svelte';
import { page as testPage, userEvent } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import { bodyText, jsonResponse } from '#lib/testResponse.js';
import '#lib/styles/app.css';
import type { EngagementOnCall } from '#lib/onCall.js';
import OnCallPaneComponent from './OnCallPane.svelte';
import type { Properties } from './OnCallPane.types.js';
import { onCallPanel, session } from './page.fixture.js';
import { componentOf } from '#testing/componentOf.js';
import { apiFetchWithSession } from '#testing/apiMock.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const OnCallPane = componentOf<Properties>(OnCallPaneComponent);

const rulePath = '/api/practices/practice-1/engagements/engagement-1/on-call-rule';
const byPractice: EngagementOnCall = { ...onCallPanel, gaps: [] };
const byWeek39: EngagementOnCall = { ...byPractice, rule: { ...onCallPanel.rule, startWeek: 39, overridden: true } };

const changed = vi.fn(async () => {});

const button = (name: string) => testPage.getByRole('button', { name, exact: true });
const radio = (name: string | RegExp) => testPage.getByRole('radio', { name });
const pick = (name: string) => radio(name).click();
const weekField = () => testPage.getByLabelText('Week of pregnancy', { exact: true });
const drawer = () => testPage.getByRole('dialog', { name: 'Change start' });
const daysShown = () => drawer().getByRole('status');

async function open(onCall: EngagementOnCall = byPractice) {
	await render(OnCallPane, {
		section: {
			session,
			reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
			clientName: 'Millie Boyd',
			clientId: 'client-1',
			dueDate: '2026-10-30',
			description: '',
			isSolo: false,
			panel: onCall,
			isUnread: false,
			today: '2026-10-01',
			now: new Date('2026-10-01T15:00:00Z'),
			isAttachQuestion: false,
			putDoulaOnWords: '',
			isDoulaWanted: false,
			canGiveDueDate: false,
			load: async () => {},
			recordGap: async () => {},
			removeGap: async () => {},
			saveDays: async () => {},
			changed,
			coverDone: async () => {},
			giveDueDate: () => {},
			putDoulaOn: () => {}
		},
		loadFailure: createRawSnippet(() => ({ render: () => '<p>Could not load.</p>' }))
	});
	await button('Change start').click();
	await expect.element(drawer()).toBeVisible();
}

const bodies = () =>
	apiFetchWithSession.mock.calls
		.filter(([, init]) => init?.method === 'PUT')
		.map(([path, init]) => [path, JSON.parse(bodyText(init)) as unknown]);

function answer(effect: () => Response, save: () => Response = () => jsonResponse({})) {
	apiFetchWithSession.mockImplementation(async (path: string) => (path.startsWith(`${rulePath}/effect`) ? effect() : save()));
}

beforeEach(async () => {
	await testPage.viewport(1280, 900);
	vi.clearAllMocks();
	apiFetchWithSession.mockReset();
	answer(() => jsonResponse({ window: { start: '2026-10-23', end: '2026-11-13' } }));
});

afterEach(() => {
	vi.useRealTimers();
});

describe('when on call starts for one birth', () => {
	it('says a birth with its own start is this birth only', async () => {
		await open(byWeek39);

		await expect.element(testPage.getByText('This birth only')).toBeVisible();
		await expect.element(radio('A week of pregnancy')).toBeChecked();
		await expect.element(weekField()).toHaveValue('39');
	});

	it('opens on the rule in force with its days, and asks the server nothing', async () => {
		await open();

		await expect.element(radio(/^The Practice's rule/)).toBeChecked();
		await expect.element(daysShown()).toHaveTextContent('On call Oct 9 to Nov 13');
		expect(apiFetchWithSession).not.toHaveBeenCalled();
	});

	it('shows the days a typed week gives before it is saved, then saves it', async () => {
		await open();
		await pick('A week of pregnancy');
		await expect.element(daysShown()).toHaveTextContent(/^$/);
		await weekField().fill('39');

		await expect.element(daysShown()).toHaveTextContent('On call Oct 23 to Nov 13');
		expect(apiFetchWithSession.mock.calls.map(([path]) => path)).toEqual([`${rulePath}/effect?startRule=gestational_week&startWeek=39`]);
		await button('Save start').click();

		await expect.element(testPage.getByText('On-call start saved.')).toBeVisible();
		expect(bodies()).toEqual([[rulePath, { startRule: 'gestational_week', startWeek: 39 }]]);
		expect(changed).toHaveBeenCalledOnce();
		await expect.element(drawer()).not.toBeInTheDocument();
	});

	it('starts on the day a Doula took the birth, from the keyboard', async () => {
		await open();
		radio(/^The Practice's rule/).element().focus();
		await userEvent.keyboard('{ArrowUp}');
		await expect.element(radio('The day a Doula took the birth')).toBeChecked();
		await expect.element(daysShown()).toHaveTextContent('On call Oct 23 to Nov 13');
		await userEvent.keyboard('{Enter}');

		await vi.waitFor(() => expect(bodies()).toEqual([[rulePath, { startRule: 'attachment_granted' }]]));
	});

	it('goes back to the Practice’s rule', async () => {
		answer(() => jsonResponse({ window: { start: '2026-10-09', end: '2026-11-13' } }));
		await open(byWeek39);
		await pick("The Practice's rule");

		await expect.element(daysShown()).toHaveTextContent('On call Oct 9 to Nov 13');
		expect(apiFetchWithSession.mock.calls[0]?.[0]).toBe(`${rulePath}/effect`);
		await button('Save start').click();

		await vi.waitFor(() => expect(bodies()).toEqual([[rulePath, {}]]));
	});

	it('says what is missing when the choice gives no days', async () => {
		answer(() => jsonResponse({ noWindowReason: 'no_due_date' }));
		await open();
		await pick('The day a Doula took the birth');

		await expect.element(daysShown()).toHaveTextContent('Add a due date to see on-call days.');
	});

	it('says nothing where the server gives neither days nor a reason', async () => {
		await open({ ...byPractice, window: undefined, noWindowReason: undefined });

		await expect.element(daysShown()).toHaveTextContent(/^$/);
	});

	it('says so when the days could not be read', async () => {
		answer(() => jsonResponse({ message: 'no' }, 500));
		await open();
		await pick('The day a Doula took the birth');

		await expect.element(daysShown()).toHaveTextContent('We could not show the new days.');
	});

	it('drops the answer to a choice already left', async () => {
		apiFetchWithSession.mockImplementationOnce(
			(_path: string, init?: RequestInit) =>
				new Promise((_resolve, reject) => {
					init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
				})
		);
		await open();
		await pick('The day a Doula took the birth');
		await vi.waitFor(() => expect(apiFetchWithSession).toHaveBeenCalledOnce());
		await pick("The Practice's rule");

		await expect.element(daysShown()).toHaveTextContent('On call Oct 9 to Nov 13');
	});

	it('puts a refused week against its field and keeps the drawer open', async () => {
		const words = 'Enter a week from 20 to 42.';
		answer(
			() => jsonResponse({}),
			() => jsonResponse({ code: 'INVALID_ARGUMENT', message: 'The on-call rule could not be saved.', details: { startWeek: words } }, 400)
		);
		await open();
		await pick('A week of pregnancy');
		await weekField().fill('12');
		await button('Save start').click();

		await expect.element(drawer().getByRole('link', { name: words })).toHaveAttribute('href', '#birth-on-call-start-week');
		await expect.element(weekField()).toHaveAccessibleDescription(new RegExp(words));
		expect(changed).not.toHaveBeenCalled();
	});

	it('changes nothing on Cancel, and hands focus back to Change start', async () => {
		await open();
		await pick('The day a Doula took the birth');
		await button('Cancel').click();

		await expect.element(button('Change start')).toHaveFocus();
		expect(bodies()).toEqual([]);
	});

	it('hands focus back to Change start on Escape from a field', async () => {
		await open(byWeek39);
		await weekField().click();
		await userEvent.keyboard('{Escape}');

		await expect.element(button('Change start')).toHaveFocus();
		expect(bodies()).toEqual([]);
	});

	it('fits a phone', async () => {
		await testPage.viewport(320, 640);
		await open(byWeek39);

		const panel = drawer().element();
		expect(panel.scrollWidth).toBeLessThanOrEqual(panel.clientWidth);
	});
});
