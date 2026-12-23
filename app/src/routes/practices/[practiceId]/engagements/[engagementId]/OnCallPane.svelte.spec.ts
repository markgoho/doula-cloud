/*
 * The On call pane (ADR-0077): one birth as a bar with its due date, and
 * the quiet acts that open a drawer. The rows of Doulas, the days and the
 * times a Doula cannot be reached are in the drawers, not on the page.
 */
import { createRawSnippet } from 'svelte';
import { page as testPage } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { registerLayoutPrimitives } from '#lib/primitives/index.js';
import '#lib/styles/app.css';
import type { EngagementOnCall } from '#lib/onCall.js';
import OnCallPaneComponent from './OnCallPane.svelte';
import type { Properties } from './OnCallPane.types.js';
import { onCallPanel, session } from './page.fixture.js';
import { defined } from '#testing/defined.js';
import { componentOf } from '#testing/componentOf.js';

vi.mock('#lib/api.js', () => import('#testing/apiMock.js'));

if (!customElements.get('center-l')) registerLayoutPrimitives();

const OnCallPane = componentOf<Properties>(OnCallPaneComponent);

const loadFailure = createRawSnippet(() => ({ render: () => '<p>Could not load.</p>' }));

const comingUp: EngagementOnCall = {
	...onCallPanel,
	window: { start: '2027-02-10', end: '2027-03-10' },
	tonight: undefined,
	gaps: [],
	doulas: onCallPanel.doulas.map((doula) => ({ ...doula, onCallFrom: '2027-02-10', onCallTo: '2027-03-10' }))
};

const firstDoula = defined(comingUp.doulas[0]);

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

type Section = Properties['section'];

function properties(overrides: Partial<Section> = {}): Properties {
	const section: Section = {
		session,
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		clientName: 'Millie Boyd',
		clientId: 'client-1',
		dueDate: '2027-02-24',
		description: '37 weeks, due Feb 24',
		isSolo: false,
		panel: comingUp,
		isUnread: false,
		today: '2027-02-08',
		now: new Date(),
		isAttachQuestion: false,
		putDoulaOnWords: '',
		isDoulaWanted: false,
		canGiveDueDate: false,
		load: async () => {},
		recordGap: async () => {},
		removeGap: async () => {},
		saveDays: async () => {},
		changed: async () => {},
		coverDone: async () => {},
		giveDueDate: () => {},
		putDoulaOn: () => {},
		...overrides
	};
	return { section, loadFailure };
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
		await render(OnCallPane, properties());

		await expect.element(testPage.getByRole('group', { name: 'Millie Boyd, Due Feb 24' })).toBeVisible();
		expect(testPage.getByRole('heading', { name: 'Doulas on this birth' }).query()).toBeNull();
	});

	it('names the quiet acts for an Owner', async () => {
		await render(OnCallPane, properties({ isAttachQuestion: true }));

		await expect.element(testPage.getByRole('button', { name: 'Change start' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Change days' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add a Doula' })).toBeVisible();
		await expect.element(testPage.getByRole('button', { name: 'Add time away' })).toBeVisible();
	});

	it('shows a Doula who is not an Owner or Admin the days and the rule, and no Change start or Change days', async () => {
		const asDoula = { ...session, roles: ['doula'] } as Section['session'];
		await render(OnCallPane, properties({ session: asDoula }));

		await expect.element(testPage.getByText('Feb 10 to Mar 10', { exact: true })).toBeVisible();
		await expect.element(testPage.getByText("The Practice's rule")).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Change start' }).query()).toBeNull();
		expect(testPage.getByRole('button', { name: 'Change days' }).query()).toBeNull();
		await expect.element(testPage.getByRole('button', { name: 'Add time away' })).toBeVisible();
	});

	it('holds a hole back from the press of a reader who cannot fill it', async () => {
		const onCall = { ...comingUp, doulas: [{ ...firstDoula, onCallTo: '2027-02-20' }] };
		const asDoula = { ...session, roles: ['doula'] } as Section['session'];
		await render(OnCallPane, properties({ panel: onCall, session: asDoula }));

		expect(testPage.getByRole('button', { name: /Nobody on call/ }).query()).toBeNull();
	});

	it('opens the drawer of available Doulas from a hole, for an Owner', async () => {
		const onCall = { ...comingUp, doulas: [{ ...firstDoula, onCallTo: '2027-02-20' }] };
		await render(OnCallPane, properties({ panel: onCall }));

		await testPage.getByRole('button', { name: /Nobody on call/ }).first().click();

		await expect.element(testPage.getByRole('dialog', { name: 'Millie Boyd' })).toBeVisible();
	});
});

describe('Change days', () => {
	it('goes straight to the form for one Doula, and Cancel closes the drawer', async () => {
		const onCall = { ...comingUp, doulas: [firstDoula] };
		await render(OnCallPane, properties({ panel: onCall }));

		await testPage.getByRole('button', { name: 'Change days' }).click();
		await expect.element(testPage.getByRole('heading', { name: /on-call days$/ })).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).click();

		expect(testPage.getByRole('heading', { name: /on-call days$/ }).query()).toBeNull();
	});

	it('lists each Doula with her days, and opens one form from its Change', async () => {
		await render(OnCallPane, properties());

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
		await render(OnCallPane, properties());

		await testPage.getByRole('button', { name: 'Add time away' }).click();
		await expect.element(testPage.getByRole('heading', { name: 'Add time away' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).click();

		expect(testPage.getByRole('heading', { name: 'Add time away' }).query()).toBeNull();
	});

	it('lists a recorded time with Change and Clear, and asks before clearing', async () => {
		await render(OnCallPane, properties({ panel: { ...comingUp, gaps: [gap] } }));

		await testPage.getByRole('button', { name: 'Add time away' }).click();
		await expect.element(testPage.getByRole('button', { name: /^Change when Bo Ng cannot be reached, from Fri Feb 12/ })).toBeVisible();
		await testPage.getByRole('button', { name: /^Clear when Bo Ng cannot be reached, from Fri Feb 12/ }).click();

		await expect.element(testPage.getByText('Clear this time a Doula cannot be reached?')).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).click();
		await expect.element(testPage.getByRole('button', { name: /^Clear when Bo Ng/ })).toBeVisible();
	});

	it('opens a recorded time as a form, and Cancel returns to the list', async () => {
		await render(OnCallPane, properties({ panel: { ...comingUp, gaps: [gap] } }));

		await testPage.getByRole('button', { name: 'Add time away' }).click();
		await testPage.getByRole('button', { name: /^Change when Bo Ng/ }).click();
		await expect.element(testPage.getByRole('heading', { name: 'Change time away' })).toBeVisible();
		await testPage.getByRole('button', { name: 'Cancel', exact: true }).click();

		await expect.element(testPage.getByRole('button', { name: /^Change when Bo Ng/ })).toBeVisible();
	});
});

describe('with no due date', () => {
	const onCall = noDueDate;

	it('names what it waits for and offers the due date to a reader who may give it', async () => {
		const onGiveDueDate = vi.fn();
		await render(OnCallPane, properties({ panel: onCall, canGiveDueDate: true, giveDueDate: onGiveDueDate }));

		await expect.element(testPage.getByText('Add a due date to see on-call days.')).toBeVisible();
		await testPage.getByRole('button', { name: 'Add due date' }).click();

		expect(onGiveDueDate).toHaveBeenCalledOnce();
	});

	it('leaves the line alone for a reader who may not give it', async () => {
		await render(OnCallPane, properties({ panel: onCall, canGiveDueDate: false, giveDueDate: vi.fn() }));

		await expect.element(testPage.getByText('Add a due date to see on-call days.')).toBeVisible();
		expect(testPage.getByRole('button', { name: 'Add due date' }).query()).toBeNull();
	});
});

describe('with no on-call days to come', () => {
	it.each(['postpartum', 'completed', 'ended_before_start'] as const)('shows no start and no Change start: %s', async (noWindowReason) => {
		await render(OnCallPane, properties({ panel: { ...noDueDate, noWindowReason } }));

		await expect.element(testPage.getByText('Starts', { exact: true })).not.toBeInTheDocument();
		await expect.element(testPage.getByRole('button', { name: 'Change start' })).not.toBeInTheDocument();
	});
});

describe('no Doula on the work yet', () => {
	it('offers the act where the reader may put one on', async () => {
		const onCall: EngagementOnCall = { ...noDueDate, noWindowReason: 'nobody_attached' };
		await render(OnCallPane, properties({ panel: onCall, isDoulaWanted: true, putDoulaOnWords: 'Add a Doula' }));

		await expect.element(testPage.getByRole('link', { name: 'Add a Doula' })).toBeVisible();
	});

	it('asks for the due date where neither is there', async () => {
		const onCall: EngagementOnCall = { ...noDueDate, noWindowReason: 'no_due_date_no_doula' };
		await render(OnCallPane, properties({ panel: onCall, isDoulaWanted: true }));

		await expect.element(testPage.getByText('Add a due date to see on-call days.')).toBeVisible();
	});

	it('says the plain sentence where no Doula is wanted', async () => {
		const onCall: EngagementOnCall = { ...noDueDate, noWindowReason: 'no_due_date_no_doula' };
		await render(OnCallPane, properties({ panel: onCall, isDoulaWanted: false }));

		await expect.element(testPage.getByText('Add a due date and a Doula.')).toBeVisible();
	});
});

describe('while it reads', () => {
	it('says what failed, with the screen\'s own retry', async () => {
		await render(OnCallPane, properties({ panel: undefined, isUnread: true }));

		await expect.element(testPage.getByText('Could not load.')).toBeVisible();
	});
});
