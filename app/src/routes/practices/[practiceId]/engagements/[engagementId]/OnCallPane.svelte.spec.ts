/*
 * The On call pane (ADR-0077): one birth as a bar with its due date, and
 * three quiet acts that open a drawer. The rows of Doulas, the days and the
 * times a Doula cannot be reached are in the drawers, not on the page.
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

const gap = {
	id: 'gap-1',
	engagementId: 'engagement-1',
	staffId: 'staff-2',
	staffName: 'Bo Ng',
	startsAt: '2027-02-12T22:00:00Z',
	endsAt: '2027-02-13T10:00:00Z'
};

function properties(overrides: Partial<Properties> = {}): Properties {
	return {
		session: session as Properties['session'],
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		clientName: 'Millie Boyd',
		clientId: 'client-1',
		dueDate: '2027-02-24',
		description: '37 weeks, due Feb 24',
		isSolo: false,
		onCall: comingUp,
		onCallError: '',
		todayInZone: '2027-02-08',
		now: new Date(),
		isAttachQuestion: false,
		putDoulaOnWords: '',
		narrowFrom: {},
		narrowTo: {},
		loadFailure,
		loadOnCall: async () => {},
		loadActivity: async () => {},
		onPutDoulaOn: () => {},
		onFilled: () => {},
		...overrides
	};
}

beforeEach(async () => {
	await testPage.viewport(1280, 900);
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2027-02-08T15:00:00Z'));
});

afterEach(() => {
	vi.useRealTimers();
});

describe('one birth as a bar', () => {
	it('draws the bar with its due date, and no list of Doulas under it', async () => {
		render(OnCallPane, properties());

		await expect.element(testPage.getByRole('group', { name: 'Millie Boyd, Due Feb 24' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Doulas on this birth' }).query()).toBeNull();
	});

	it('names the three quiet acts for an Owner', async () => {
		render(OnCallPane, properties({ isAttachQuestion: true }));

		await expect.element(testPage.getByRole('button', { name: 'Change days' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add a Doula' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Time away' })).toBeVisible();
	});

	it('draws no Change days for a Doula who is not an Owner or Admin', async () => {
		const asDoula = { ...session, roles: ['doula'] } as Properties['session'];
		render(OnCallPane, properties({ session: asDoula }));

		expect(testPage.getByRole('button', { name: 'Change days' }).query()).toBeNull();
		await expect.element(testPage.getByRole('button', { name: 'Time away' })).toBeVisible();
	});

	it('holds a hole back from the press of a reader who cannot fill it', async () => {
		const onCall = { ...comingUp, doulas: [{ ...comingUp.doulas[0]!, onCallTo: '2027-02-20' }] };
		const asDoula = { ...session, roles: ['doula'] } as Properties['session'];
		render(OnCallPane, properties({ onCall, session: asDoula }));

		expect(testPage.getByRole('button', { name: /Nobody on call/ }).query()).toBeNull();
	});

	it('opens the drawer of available Doulas from a hole, for an Owner', async () => {
		const onCall = { ...comingUp, doulas: [{ ...comingUp.doulas[0]!, onCallTo: '2027-02-20' }] };
		render(OnCallPane, properties({ onCall }));

		await testPage.getByRole('button', { name: /Nobody on call/ }).first().click();

		await expect.element(testPage.getByRole('dialog', { name: 'Millie Boyd' })).toBeVisible();
	});
});

describe('Change days', () => {
	it('goes straight to the form for one Doula, and Cancel closes the drawer', async () => {
		const onCall = { ...comingUp, doulas: [comingUp.doulas[0]!] };
		render(OnCallPane, properties({ onCall }));

		await testPage.getByRole('button', { name: 'Change days' }).click();
		await expect.element(testPage.getByRole('heading', { name: /on-call days$/ })).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).click();

		expect(testPage.getByRole('heading', { name: /on-call days$/ }).query()).toBeNull();
	});

	it('lists each Doula with her days, and opens one form from its Change', async () => {
		render(OnCallPane, properties());

		await testPage.getByRole('button', { name: 'Change days' }).click();
		await expect.element(testPage.getByRole('button', { name: 'Change days for Bo Ng' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Change days for Bo Ng' }).click();

		await expect.element(testPage.getByRole('heading', { name: "Change Bo Ng's on-call days" })).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).click();
		await expect.element(testPage.getByRole('button', { name: 'Change days for Bo Ng' })).toBeVisible();
	});
});

describe('Time away', () => {
	it('opens the form at once while no time is recorded, and Cancel closes it', async () => {
		render(OnCallPane, properties());

		await testPage.getByRole('button', { name: 'Time away' }).click();
		await expect.element(testPage.getByRole('heading', { name: 'Add a time a Doula cannot be reached' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).click();

		expect(testPage.getByRole('heading', { name: 'Add a time a Doula cannot be reached' }).query()).toBeNull();
	});

	it('lists a recorded time with Change and Clear, and asks before clearing', async () => {
		render(OnCallPane, properties({ onCall: { ...comingUp, gaps: [gap] } }));

		await testPage.getByRole('button', { name: 'Time away' }).click();
		await expect.element(testPage.getByRole('button', { name: /^Change when Bo Ng cannot be reached, from Fri Feb 12/ })).toBeVisible();
		await testPage.getByRole('button', { name: /^Clear when Bo Ng cannot be reached, from Fri Feb 12/ }).click();

		await expect.element(testPage.getByText('Clear this time a Doula cannot be reached?')).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).click();
		await expect.element(testPage.getByRole('button', { name: /^Clear when Bo Ng/ })).toBeVisible();
	});

	it('opens a recorded time as a form, and Cancel returns to the list', async () => {
		render(OnCallPane, properties({ onCall: { ...comingUp, gaps: [gap] } }));

		await testPage.getByRole('button', { name: 'Time away' }).click();
		await testPage.getByRole('button', { name: /^Change when Bo Ng/ }).click();
		await expect.element(testPage.getByRole('heading', { name: 'Change when a Doula cannot be reached' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).click();

		await expect.element(testPage.getByRole('button', { name: /^Change when Bo Ng/ })).toBeVisible();
	});
});

describe('with no due date', () => {
	const onCall = noDueDate;

	it('names what it waits for and offers the due date to a reader who may give it', async () => {
		const onGiveDueDate = vi.fn();
		render(OnCallPane, properties({ onCall, canGiveDueDate: true, onGiveDueDate }));

		await expect.element(testPage.getByText('No due date yet, so there are no on-call days.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Give the due date' }).click();

		expect(onGiveDueDate).toHaveBeenCalledOnce();
	});

	it('leaves the line alone for a reader who may not give it', async () => {
		render(OnCallPane, properties({ onCall, canGiveDueDate: false, onGiveDueDate: vi.fn() }));

		await expect.element(testPage.getByText('No due date yet, so there are no on-call days.')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Give the due date' }).query()).toBeNull();
	});
});

describe('no Doula on the work yet', () => {
	it('offers the act where the reader may put one on', async () => {
		const onCall: EngagementOnCall = { ...noDueDate, noWindowReason: 'nobody_attached' };
		render(OnCallPane, properties({ onCall, isDoulaWanted: true, putDoulaOnWords: 'Put a Doula on this birth' }));

		await expect.element(testPage.getByRole('link', { name: 'Put a Doula on this birth' })).toBeVisible();
	});

	it('asks for the due date where neither is there', async () => {
		const onCall: EngagementOnCall = { ...noDueDate, noWindowReason: 'no_due_date_no_doula' };
		render(OnCallPane, properties({ onCall, isDoulaWanted: true }));

		await expect.element(testPage.getByText('No due date yet, so there are no on-call days.')).toBeVisible();
	});

	it('says the plain sentence where no Doula is wanted', async () => {
		const onCall: EngagementOnCall = { ...noDueDate, noWindowReason: 'no_due_date_no_doula' };
		render(OnCallPane, properties({ onCall, isDoulaWanted: false }));

		await expect.element(testPage.getByText('No due date and no Doula yet.')).toBeVisible();
	});
});

describe('while it reads', () => {
	it('says what failed, with the screen\'s own retry', async () => {
		render(OnCallPane, properties({ onCall: undefined, onCallError: 'x' }));

		await expect.element(testPage.getByText('Could not load.')).toBeVisible();
	});
});
