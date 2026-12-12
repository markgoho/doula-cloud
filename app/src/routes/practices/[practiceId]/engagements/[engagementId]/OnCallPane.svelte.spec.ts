/*
 * The On call pane before its days and with no due date (#2755): an empty
 * section is its heading, one line and its act.
 */
import { createRawSnippet, type ComponentProps } from 'svelte';
import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import type { EngagementOnCall } from '#lib/onCall.js';
import OnCallPane from './OnCallPane.svelte';
import { onCallPanel, session } from './page.fixture.js';

vi.mock('#lib/api.js', () => ({ apiFetchWithSession: vi.fn(), apiBaseURL: () => '' }));

if (!customElements.get('center-l')) registerLayoutPrimitives();

type Properties = ComponentProps<typeof OnCallPane>;

const loadFailure = createRawSnippet(() => ({ render: () => '<p>Could not load.</p>' }));

const comingUp: EngagementOnCall = {
	...onCallPanel,
	window: { start: '2027-02-10', end: '2027-03-10' },
	tonight: undefined,
	gaps: [],
	doulas: onCallPanel.doulas.map((doula) => ({ ...doula, onCallFrom: '2027-02-10', onCallTo: '2027-03-10' }))
};

const noDueDate: EngagementOnCall = {
	noWindowReason: 'no_due_date',
	rule: onCallPanel.rule,
	doulas: [],
	gaps: []
};

function properties(overrides: Partial<Properties> = {}): Properties {
	return {
		session: session as Properties['session'],
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		onCall: comingUp,
		onCallError: '',
		isOnCallEnded: false,
		todayInZone: '2026-11-14',
		now: new Date(),
		isAttachQuestion: false,
		putDoulaOnWords: '',
		narrowFrom: {},
		narrowTo: {},
		loadFailure,
		loadOnCall: async () => {},
		loadActivity: async () => {},
		onPutDoulaOn: () => {},
		...overrides
	};
}

beforeEach(async () => {
	await testPage.viewport(1280, 900);
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-11-14T15:00:00Z'));
});

afterEach(() => {
	vi.useRealTimers();
});

describe('before its days', () => {
	it('says when on call starts and holds back the rows until Change days opens them', async () => {
		render(OnCallPane, properties());

		await expect.element(testPage.getByText('On call starts Wed Feb 10, 2027, at 37 weeks.')).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add a time a Doula cannot be reached' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Doulas on this birth' }).query()).toBeNull();
		expect(testPage.getByRole('heading', { name: 'When a Doula cannot be reached' }).query()).toBeNull();

		await testPage.getByRole('button', { name: 'Change days', exact: true }).click();

		await expect.element(testPage.getByRole('heading', { name: 'Doulas on this birth' })).toHaveFocus();
		await expect.element(testPage.getByText('On call from 37 weeks.')).toBeVisible();
	});

	it('closes the rows with Cancel and with Escape, and hands focus back to the opener', async () => {
		render(OnCallPane, properties());

		await testPage.getByRole('button', { name: 'Change days', exact: true }).click();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).click();
		await expect.element(testPage.getByRole('button', { name: 'Change days', exact: true })).toHaveFocus();

		await testPage.getByRole('button', { name: 'Change days', exact: true }).click();
		await testPage.getByRole('heading', { name: 'Doulas on this birth' }).click();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).element().focus();
		document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
		await expect.element(testPage.getByRole('button', { name: 'Change days', exact: true })).toHaveFocus();
	});

	it('says only the day when the rule is not a gestational week', async () => {
		const onCall = { ...comingUp, rule: { ...comingUp.rule, startRule: 'attachment_granted' as const } };
		render(OnCallPane, properties({ onCall: onCall }));

		await expect.element(testPage.getByText('On call starts Wed Feb 10, 2027.')).toBeVisible();
	});

	it('draws no Change days for a Doula who is not an Owner or Admin', async () => {
		const asDoula = { ...session, roles: ['doula'] } as Properties['session'];
		render(OnCallPane, properties({ session: asDoula }));

		await expect.element(testPage.getByText('On call starts Wed Feb 10, 2027, at 37 weeks.')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Change days', exact: true }).query()).toBeNull();
	});

	it('shows a recorded time a Doula cannot be reached once there is one', async () => {
		const gap = {
			id: 'gap-1',
			engagementId: 'engagement-1',
			staffId: 'staff-2',
			staffName: 'Bo Ng',
			startsAt: '2027-02-12T22:00:00Z',
			endsAt: '2027-02-13T10:00:00Z'
		};
		render(OnCallPane, properties({ onCall: { ...comingUp, gaps: [gap] } }));

		await expect.element(testPage.getByRole('heading', { name: 'When a Doula cannot be reached' })).toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: /^Change when Bo Ng cannot be reached, from Fri Feb 12/ }))
			.toBeVisible();
		await expect
			.element(testPage.getByRole('button', { name: /^Clear when Bo Ng cannot be reached, from Fri Feb 12/ }))
			.toBeVisible();
	});
});

describe('with no due date', () => {
	const onCall = noDueDate;

	it('names what it waits for and offers the due date to a reader who may give it', async () => {
		const onGiveDueDate = vi.fn();
		render(OnCallPane, properties({ onCall, canGiveDueDate: true, onGiveDueDate }));

		await expect.element(testPage.getByText('No due date yet, so there are no on-call days.')).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'When a Doula cannot be reached' }).query()).toBeNull();
		await testPage.getByRole('button', { name: 'Give the due date' }).click();

		expect(onGiveDueDate).toHaveBeenCalledOnce();
	});

	it('leaves the line alone for a reader who may not give it', async () => {
		render(OnCallPane, properties({ onCall, canGiveDueDate: false, onGiveDueDate: vi.fn() }));

		await expect.element(testPage.getByText('No due date yet, so there are no on-call days.')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Give the due date' }).query()).toBeNull();
	});
});

describe('nobody on call tonight', () => {
	const doulas = [
		{ staffId: 'staff-1', name: 'Priya Raman', onCallFrom: '2026-10-09', onCallTo: '2026-11-20', otherBirthsTonight: 0 },
		{ staffId: 'staff-2', name: 'Bethany Kroll', onCallFrom: '2026-10-09', onCallTo: '2026-11-20', otherBirthsTonight: 0 }
	];
	const later = {
		id: 'gap-9',
		engagementId: 'engagement-1',
		staffId: 'staff-2',
		staffName: 'Bethany Kroll',
		startsAt: '2026-11-15T00:00:00Z',
		endsAt: '2026-11-15T10:00:00Z'
	};
	const nobody: EngagementOnCall = {
		...onCallPanel,
		window: { start: '2026-10-09', end: '2026-11-20' },
		doulas,
		gaps: [later],
		tonight: { holders: [], isNobody: true }
	};

	it('says when a time a Doula cannot be reached that starts later today begins', async () => {
		render(OnCallPane, properties({ onCall: nobody }));

		await expect
			.element(testPage.getByText('Nobody on call from 7:00pm: Bethany Kroll cannot be reached until Sun Nov 15, 5:00am.'))
			.toBeVisible();
	});

	it('says only that nobody is on call tonight when no time a Doula cannot be reached is behind it', async () => {
		render(OnCallPane, properties({ onCall: { ...nobody, gaps: [] } }));

		await expect.element(testPage.getByText('Nobody on call tonight.')).toBeVisible();
	});

	it('words the cover as an act, for tonight when the time a Doula cannot be reached has not begun', async () => {
		render(OnCallPane, properties({ onCall: nobody }));

		await expect.element(testPage.getByRole('button', { name: 'Put Priya on call tonight' })).toBeVisible();
	});

	it('reads the instant the screen hands it, not the one it mounted at', async () => {
		render(OnCallPane, properties({ onCall: nobody, now: new Date('2026-11-15T01:00:00Z') }));

		await expect.element(testPage.getByRole('button', { name: 'Put Priya on call until Sun Nov 15, 5:00am' })).toBeVisible();
		expect(testPage.getByText(/Nobody on call from 7:00pm/).query()).toBeNull();
	});

	it('words the cover until the time ends while the time a Doula cannot be reached is open', async () => {
		const open = { ...later, startsAt: '2026-11-14T10:00:00Z' };
		render(OnCallPane, properties({ onCall: { ...nobody, gaps: [open] } }));

		await expect.element(testPage.getByRole('button', { name: 'Put Priya on call until Sun Nov 15, 5:00am' })).toBeVisible();
	});
});

describe('no Doula on the work yet', () => {
	const noDoula: EngagementOnCall = { ...comingUp, doulas: [], tonight: undefined };

	it('opens on the state, then the act to fix it, then when on call starts', async () => {
		render(OnCallPane, properties({ onCall: noDoula, isDoulaWanted: true, isAttachQuestion: true, putDoulaOnWords: 'Put a Doula on this birth' }));

		await expect.element(testPage.getByText('No Doula on this work yet.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Put a Doula on this birth' })).toBeVisible();
		await expect.element(testPage.getByText('On call starts Wed Feb 10, 2027, at 37 weeks.')).toBeVisible();
	});

	it('names the state without the act where the reader may not put a Doula on', async () => {
		render(OnCallPane, properties({ onCall: noDoula, isDoulaWanted: true }));

		await expect.element(testPage.getByText('No Doula on this work yet.')).toBeVisible();
		expect(testPage.getByRole('link', { name: 'Put a Doula on this birth' }).query()).toBeNull();
	});

	it('says the state once, and draws the act once, where there are no days at all', async () => {
		const onCall: EngagementOnCall = { ...noDueDate, noWindowReason: 'nobody_attached' };
		render(OnCallPane, properties({ onCall, isDoulaWanted: true, putDoulaOnWords: 'Put a Doula on this birth' }));

		await expect.element(testPage.getByText('No Doula on this work yet.')).toBeVisible();
		expect(testPage.getByText('No Doula is on this birth yet.').query()).toBeNull();
		expect(testPage.getByRole('link', { name: 'Put a Doula on this birth' }).elements()).toHaveLength(1);
	});

	it('asks for the due date in place of the no-Doula sentence when neither is there', async () => {
		const onCall: EngagementOnCall = { ...noDueDate, noWindowReason: 'no_due_date_no_doula' };
		render(OnCallPane, properties({ onCall, isDoulaWanted: true }));

		await expect.element(testPage.getByText('No Doula on this work yet.')).toBeVisible();
		await expect.element(testPage.getByText('No due date yet, so there are no on-call days.')).toBeVisible();
	});

	it('still offers the act under the plain sentence where no Doula is wanted but the reader may put one on', async () => {
		const onCall: EngagementOnCall = { ...noDueDate, noWindowReason: 'nobody_attached' };
		render(OnCallPane, properties({ onCall, isDoulaWanted: false, putDoulaOnWords: 'Put yourself on this birth' }));

		await expect.element(testPage.getByText('No Doula is on this birth yet.')).toBeVisible();
		await expect.element(testPage.getByRole('link', { name: 'Put yourself on this birth' })).toBeVisible();
	});

	it('leaves the plain sentence where no Doula is wanted', async () => {
		const onCall: EngagementOnCall = { ...noDueDate, noWindowReason: 'no_due_date_no_doula' };
		render(OnCallPane, properties({ onCall, isDoulaWanted: false }));

		await expect.element(testPage.getByText('No due date and no Doula yet.')).toBeVisible();
		expect(testPage.getByText('No Doula on this work yet.').query()).toBeNull();
	});
});
