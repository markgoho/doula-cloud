import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { fixToday } from '#testing/fixedToday.js';
import { render } from 'vitest-browser-svelte';
import BirthOutcomeSection from './BirthOutcomeSection.svelte';
import { type BirthOutcomeResult } from '#lib/engagementDetail.js';

const recorded: BirthOutcomeResult = {
	kind: 'recorded',
	facts: { birthOutcome: 'live_birth', pregnancyEndedOn: '2026-08-14' }
};

/*
 * The map the component hands `onRecord` alongside every request (#488):
 * the BFF's own field names against this component's control ids, so a
 * `details` entry the endpoint sends lands on the right box. Asserted on
 * every call rather than ignored with `expect.anything()`, because a
 * key that stopped matching would silently untarget the refusal.
 */
const BIRTH_OUTCOME_FIELD_IDS = {
	birthOutcome: 'birth-outcome-live_birth',
	pregnancyEndedOn: 'pregnancy-ended-on-day',
	babies: 'babies',
	babiesBornAlive: 'babies-born-alive'
};

const frozen: BirthOutcomeResult = {
	kind: 'confirmable',
	message: 'this care already has a birth outcome; only a Practice Owner can correct it'
};

interface SetupOptions {
	outcome?: string;
	endedOn?: string;
	babies?: number;
	babiesBornAlive?: number;
	kind?: string;
	recordedBy?: string;
	recordedOn?: string;
	canRecord?: boolean;
	canCorrect?: boolean;
	isKept?: boolean;
	result?: BirthOutcomeResult;
	/** What the *second* send answers, for the press-through: the first
	 * is refused as frozen and the re-send with `correction: true` is a
	 * separate answer. */
	thenResult?: BirthOutcomeResult;
}

async function setup({
	outcome,
	endedOn,
	babies,
	babiesBornAlive,
	kind = 'birth',
	recordedBy,
	recordedOn,
	canRecord = true,
	canCorrect = true,
	isKept,
	result = recorded,
	thenResult
}: SetupOptions = {}) {
	let isFirst = true;
	const onRecord = vi.fn(async () => {
		if (isFirst || thenResult === undefined) {
			isFirst = false;
			return result;
		}
		return thenResult;
	});
	const screen = await render(BirthOutcomeSection, {
		outcome,
		endedOn,
		babies,
		babiesBornAlive,
		timeZone: 'America/New_York',
		kind,
		recordedBy,
		recordedOn,
		canRecord,
		canCorrect,
		isKept,
		onRecord
	});
	return { onRecord, rerender: screen.rerender };
}

async function openCorrection() {
	await page.getByRole('button', { name: 'Correct what was recorded' }).click();
}

async function chooseAndDate(option: string, month: string, day: string, year: string) {
	await page.getByLabelText(option).click();
	await page.getByLabelText('Month').fill(month);
	await page.getByLabelText('Day').fill(day);
	await page.getByLabelText('Year').fill(year);
}

async function recordLiveBirth() {
		await chooseAndDate('A baby was born alive', '8', '14', '2026');
		await page.getByRole('button', { name: 'Record this outcome' }).click();
}

const REFUSED_CLEAR = "Once care has ended, its birth outcome can't be removed, even if the care is reopened. Correct what was recorded instead.";

const frozenHeading = () => page.getByRole('heading', { name: 'This care already has a recorded outcome' });

fixToday('2026-12-10');

describe('BirthOutcomeSection', () => {
	it('is the question itself while nothing is recorded, with no opener and no Cancel', async () => {
		await setup();

		await expect.element(page.getByText('What happened to the pregnancy?')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Record this outcome' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Record what happened' }))
			.not.toBeInTheDocument();
	});

	it('offers a contractor Doula only the words that nothing is recorded', async () => {
		await setup({ canRecord: false, canCorrect: false });

		await expect.element(page.getByText('Nothing recorded yet')).toBeVisible();
		await expect
			.element(page.getByText('What happened to the pregnancy?'))
			.not.toBeInTheDocument();
		await expect.element(page.getByRole('button')).not.toBeInTheDocument();
	});

	it('asks about the pregnancy without presuming a living baby', async () => {
		await setup();

		await expect.element(page.getByText('What happened to the pregnancy?')).toBeVisible();
		await expect.element(page.getByLabelText('A baby was born alive')).toBeVisible();
		await expect
			.element(page.getByLabelText('The pregnancy ended without a living baby'))
			.toBeVisible();
		await expect
			.element(page.getByLabelText('Not known how the pregnancy ended'))
			.toBeVisible();
	});

	it('asks for the date the pregnancy ended, as three boxes', async () => {
		await setup();
		await page.getByLabelText('A baby was born alive').click();

		await expect.element(page.getByText('When did the pregnancy end?')).toBeVisible();
		await expect.element(page.getByLabelText('Month')).toBeVisible();
		await expect.element(page.getByLabelText('Day')).toBeVisible();
		await expect.element(page.getByLabelText('Year')).toBeVisible();
	});

	it('does not ask for a date at all when the Practice never learned', async () => {
		await setup();
		await page.getByLabelText('Not known how the pregnancy ended').click();

		await expect.element(page.getByText('When did the pregnancy end?')).not.toBeInTheDocument();
		await expect.element(page.getByLabelText('Month')).not.toBeInTheDocument();
	});

	it('records the outcome and the date the pregnancy ended', async () => {
		const { onRecord } = await setup();
		await chooseAndDate('The pregnancy ended without a living baby', '8', '14', '2026');
		await page.getByRole('button', { name: 'Record this outcome' }).click();

		expect(onRecord).toHaveBeenCalledWith(
			{ birthOutcome: 'loss', pregnancyEndedOn: '2026-08-14' },
			BIRTH_OUTCOME_FIELD_IDS
		);
	});

	it('sends no date, and no correction flag, for a first unknown outcome', async () => {
		const { onRecord } = await setup();
		await page.getByLabelText('Not known how the pregnancy ended').click();
		await page.getByRole('button', { name: 'Record this outcome' }).click();

		expect(onRecord).toHaveBeenCalledWith(
			{ birthOutcome: 'unknown', pregnancyEndedOn: undefined },
			BIRTH_OUTCOME_FIELD_IDS
		);
	});

	it('refuses a submit with nothing chosen', async () => {
		const { onRecord } = await setup();
		await page.getByRole('button', { name: 'Record this outcome' }).click();

		await expect
			.element(page.getByText('Select what happened to the pregnancy').first())
			.toBeVisible();
		expect(onRecord).not.toHaveBeenCalled();
	});

	it('refuses an outcome with no date, naming the date and linking to the month box', async () => {
		const { onRecord } = await setup();
		await page.getByLabelText('A baby was born alive').click();
		await page.getByRole('button', { name: 'Record this outcome' }).click();

		await expect
			.element(page.getByRole('link', { name: 'Enter the date the pregnancy ended' }))
			.toHaveAttribute('href', '#pregnancy-ended-on-month');
		await expect.element(page.getByLabelText('Month')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(page.getByLabelText('Day')).toHaveAttribute('aria-invalid', 'false');
		expect(onRecord).not.toHaveBeenCalled();
	});

	it('refuses a date that is not a real one, naming the box the day is wrong in', async () => {
		const { onRecord } = await setup();
		await chooseAndDate('A baby was born alive', '2', '30', '2026');
		await page.getByRole('button', { name: 'Record this outcome' }).click();

		await expect
			.element(page.getByRole('link', { name: 'Day must be between 1 and 28' }))
			.toHaveAttribute('href', '#pregnancy-ended-on-day');
		await expect.element(page.getByLabelText('Day')).toHaveAttribute('aria-invalid', 'true');
		await expect.element(page.getByLabelText('Month')).toHaveAttribute('aria-invalid', 'false');
		expect(onRecord).not.toHaveBeenCalled();
	});

	it('reads a recorded outcome as a statement: what, the day, and who recorded it', async () => {
		await setup({
			outcome: 'live_birth',
			endedOn: '2026-08-14',
			recordedBy: 'Priya Raman',
			recordedOn: 'Nov 28',
			canCorrect: false
		});

		await expect.element(page.getByText('The baby was born alive')).toBeVisible();
		await expect.element(page.getByText('Aug 14')).toBeVisible();
		await expect.element(page.getByText('Recorded Nov 28 by Priya Raman')).toBeVisible();
		await expect.element(page.getByText('What happened to the pregnancy?')).not.toBeInTheDocument();
	});

	it('asks how many were born alive only for more than one baby, and sends both counts', async () => {
		const { onRecord } = await setup();
		await chooseAndDate('A baby was born alive', '8', '14', '2026');

		await expect.element(page.getByLabelText('How many babies?')).toHaveValue('1');
		await expect.element(page.getByLabelText('How many were born alive?')).not.toBeInTheDocument();
		await page.getByLabelText('How many babies?').fill('2');
		await expect.element(page.getByText(/^The day the last baby was born/)).toBeVisible();
		await page.getByLabelText('How many were born alive?').fill('1');
		await page.getByRole('button', { name: 'Record this outcome' }).click();

		expect(onRecord).toHaveBeenCalledWith(
			{ birthOutcome: 'live_birth', pregnancyEndedOn: '2026-08-14', babies: 2, babiesBornAlive: 1 },
			BIRTH_OUTCOME_FIELD_IDS
		);
	});

	it('asks nothing of how many were born alive after a loss of more than one', async () => {
		const { onRecord } = await setup();
		await chooseAndDate('The pregnancy ended without a living baby', '8', '14', '2026');
		await page.getByLabelText('How many babies?').fill('2');
		await expect.element(page.getByLabelText('How many were born alive?')).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Record this outcome' }).click();

		expect(onRecord).toHaveBeenCalledWith(
			{ birthOutcome: 'loss', pregnancyEndedOn: '2026-08-14', babies: 2 },
			BIRTH_OUTCOME_FIELD_IDS
		);
	});

	it.each([
		{ babies: '', alive: undefined, message: 'Enter how many babies there were, from 1 to 9', href: '#babies' },
		{ babies: '12', alive: undefined, message: 'Enter how many babies there were, from 1 to 9', href: '#babies' },
		{ babies: '2', alive: '', message: 'Enter how many babies were born alive, from 1 to 2', href: '#babies-born-alive' },
		{ babies: '2', alive: '3', message: 'Enter how many babies were born alive, from 1 to 2', href: '#babies-born-alive' }
	])('refuses $babies babies with "$alive" born alive', async ({ babies, alive, message, href }) => {
		const { onRecord } = await setup();
		await chooseAndDate('A baby was born alive', '8', '14', '2026');
		await page.getByLabelText('How many babies?').fill(babies);
		if (alive !== undefined) await page.getByLabelText('How many were born alive?').fill(alive);
		await page.getByRole('button', { name: 'Record this outcome' }).click();

		await expect.element(page.getByRole('link', { name: message })).toHaveAttribute('href', href);
		expect(onRecord).not.toHaveBeenCalled();
	});

	it('reads one of twins not born alive as both facts, with the Birth Plan closed', async () => {
		await setup({ outcome: 'live_birth', endedOn: '2026-08-14', babies: 2, babiesBornAlive: 1 });

		await expect.element(page.getByText('One baby was born alive and one was not')).toBeVisible();
		await expect
			.element(page.getByText('The Birth Plan is closed to the Client, and a new one is no longer offered.'))
			.toBeVisible();
		await expect.element(page.getByText('The record shows the day the last baby was born.')).toBeVisible();

		await openCorrection();
		await expect.element(page.getByLabelText('How many babies?')).toHaveValue('2');
		await expect.element(page.getByLabelText('How many were born alive?')).toHaveValue('1');
	});

	it('says how many babies a loss was of, and leaves the count alive to be asked', async () => {
		await setup({ outcome: 'loss', endedOn: '2026-08-14', babies: 2 });
		await expect.element(page.getByText('2 babies')).toBeVisible();

		await openCorrection();
		await page.getByLabelText('A baby was born alive').click();
		await expect.element(page.getByLabelText('How many were born alive?')).toHaveValue('');
	});

	it('opens a correction of twins both born alive with both counted', async () => {
		await setup({ outcome: 'live_birth', endedOn: '2026-08-14', babies: 2 });
		await expect.element(page.getByText('Both babies were born alive')).toBeVisible();
		await openCorrection();
		await expect.element(page.getByLabelText('How many were born alive?')).toHaveValue('2');
	});

	it('says nothing of who recorded it when no row carries that', async () => {
		await setup({ outcome: 'unknown', canCorrect: false });

		await expect.element(page.getByText('Not known how the pregnancy ended')).toBeVisible();
		await expect.element(page.getByText(/^Recorded /)).not.toBeInTheDocument();
	});

	it('lists what a recorded live birth changed, and what a loss changed', async () => {
		await setup({ outcome: 'live_birth', endedOn: '2026-08-14' });

		await expect.element(page.getByRole('heading', { name: 'What this changed' })).toBeVisible();
		await expect.element(page.getByText('On call has ended.')).toBeVisible();
		await expect.element(page.getByText('A new Birth Plan is no longer offered.')).toBeVisible();
		await expect.element(page.getByText('The record shows the day the baby was born.')).toBeVisible();
	});

	it('lists the Birth Plan as closed to the Client after a loss', async () => {
		await setup({ outcome: 'loss', endedOn: '2026-08-14' });

		await expect
			.element(page.getByText('The Birth Plan is closed to the Client, and a new one is no longer offered.'))
			.toBeVisible();
		await expect.element(page.getByText('The due date and weeks along are no longer shown.')).toBeVisible();
		await expect
			.element(page.getByText('The record shows the day the baby was born.'))
			.not.toBeInTheDocument();
	});

	it('lists no changes on a postpartum Engagement whose outcome is a loss', async () => {
		await setup({ outcome: 'loss', endedOn: '2026-08-14', kind: 'postpartum' });

		await expect
			.element(page.getByRole('heading', { name: 'What this changed' }))
			.not.toBeInTheDocument();
	});

	it('offers no edit affordance on a recorded outcome to anyone but an Owner', async () => {
		await setup({ outcome: 'loss', endedOn: '2026-08-14', canCorrect: false });

		await expect
			.element(page.getByRole('button', { name: 'Correct what was recorded' }))
			.not.toBeInTheDocument();
		await expect
			.element(page.getByRole('button', { name: 'Remove this record' }))
			.not.toBeInTheDocument();
	});

	it('lets an Owner correct a recorded outcome, naming it as a correction', async () => {
		const { onRecord } = await setup({ outcome: 'loss', endedOn: '2026-08-14' });
		await openCorrection();

		// Prefilled with what is recorded, so a correction of the date alone
		// does not mean retyping the outcome.
		await expect.element(page.getByLabelText('Year')).toHaveValue('2026');
		await page.getByLabelText('A baby was born alive').click();
		await page.getByRole('button', { name: 'Save the correction' }).click();

		expect(onRecord).toHaveBeenCalledWith(
			{ birthOutcome: 'live_birth', pregnancyEndedOn: '2026-08-14', correction: true },
			BIRTH_OUTCOME_FIELD_IDS
		);
	});

	it('lets an Owner clear a wrongly recorded outcome, behind a named confirmation', async () => {
		const { onRecord } = await setup({ outcome: 'loss', endedOn: '2026-08-14' });
		await page.getByRole('button', { name: 'Remove this record' }).click();

		await expect
			.element(page.getByRole('heading', { name: 'Remove the recorded outcome?' }))
			.toBeVisible();
		await page.getByRole('dialog').getByRole('button', { name: 'Remove this record' }).click();

		expect(onRecord).toHaveBeenCalledWith(
			// eslint-disable-next-line unicorn/no-null -- the wire value for a clear.
			{ birthOutcome: null, correction: true },
			BIRTH_OUTCOME_FIELD_IDS
		);
	});

	it('renders a frozen row as a confirmation an Owner presses through', async () => {
		const { onRecord } = await setup({ result: frozen });
		await recordLiveBirth();

		await expect.element(frozenHeading()).toBeVisible();
		await expect.element(page.getByText(frozen.message)).toBeVisible();

		await page.getByRole('button', { name: 'Overwrite the outcome' }).click();

		expect(onRecord).toHaveBeenLastCalledWith(
			{ birthOutcome: 'live_birth', pregnancyEndedOn: '2026-08-14', correction: true },
			BIRTH_OUTCOME_FIELD_IDS
		);
	});

	it('reports a refusal of the pressed-through correction itself', async () => {
		await setup({
			result: frozen,
			thenResult: {
				kind: 'errors',
				errors: [{ message: 'only a Practice Owner can correct a recorded birth outcome' }]
			}
		});
		await recordLiveBirth();
		await page.getByRole('button', { name: 'Overwrite the outcome' }).click();

		await expect
			.element(page.getByText('only a Practice Owner can correct a recorded birth outcome').first())
			.toBeVisible();
	});

	it('renders a frozen row as itself to a reader who cannot press through it', async () => {
		await setup({ canCorrect: false, result: frozen });
		await recordLiveBirth();

		await expect.element(frozenHeading()).not.toBeInTheDocument();
		await expect.element(page.getByText(frozen.message).first()).toBeVisible();
	});

	it('renders every other refusal as itself', async () => {
		await setup({
			result: { kind: 'errors', errors: [{ message: 'this care has no birth outcome to correct' }] }
		});
		await page.getByLabelText('Not known how the pregnancy ended').click();
		await page.getByRole('button', { name: 'Record this outcome' }).click();

		await expect
			.element(page.getByText('this care has no birth outcome to correct').first())
			.toBeVisible();
	});

	// #4318: work completed at least once keeps its outcome, so no removal
	// is offered. It can still be corrected.
	it('offers a correction and no removal on kept work', async () => {
		await setup({ outcome: 'loss', endedOn: '2026-08-14', isKept: true });

		await expect.element(page.getByRole('button', { name: 'Correct what was recorded' })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Remove this record' })).not.toBeInTheDocument();
	});

	it('reports a refused clear where it happened, not as a refused form', async () => {
		// The BFF's own sentence for a page whose reading went stale: the
		// Engagement was completed after this page loaded (#2308).
		await setup({
			outcome: 'loss',
			endedOn: '2026-08-14',
			result: { kind: 'errors', errors: [{ message: REFUSED_CLEAR }] }
		});
		await page.getByRole('button', { name: 'Remove this record' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Remove this record' }).click();

		await expect.element(page.getByText(REFUSED_CLEAR).first()).toBeVisible();
		// A Notice, not the summary: no field was filled in, so there is
		// nothing to send her back to (#467).
		await expect.element(page.getByText('There is a problem')).not.toBeInTheDocument();
	});

	// A dropped connection is not a refusal the BFF wrote; without the
	// wrapper it would reject into nothing and leave the screen unchanged.
	it('says so when the clear never reaches the service', async () => {
		const onRecord = vi.fn(async () => {
			throw new Error('Failed to fetch');
		});
		await render(BirthOutcomeSection, {
			outcome: 'loss',
			endedOn: '2026-08-14',
			timeZone: 'America/New_York',
			kind: 'birth',
			canRecord: true,
			canCorrect: true,
			onRecord
		});
		await page.getByRole('button', { name: 'Remove this record' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Remove this record' }).click();

		await expect.element(page.getByText('Failed to fetch')).toBeVisible();
	});

	// The date refusal lives beside the summary's own copy, so it has to
	// be cleared beside it too.
	it('reopens the question with no stale refusal against the date boxes', async () => {
		await setup({ outcome: 'unknown' });
		await openCorrection();
		await page.getByLabelText('A baby was born alive').click();
		await page.getByRole('button', { name: 'Save the correction' }).click();
		await expect
			.element(page.getByText('Enter the date the pregnancy ended').first())
			.toBeVisible();

		await page.getByRole('button', { name: 'Cancel' }).click();
		await openCorrection();
		await page.getByLabelText('A baby was born alive').click();

		await expect
			.element(page.getByText('Enter the date the pregnancy ended'))
			.not.toBeInTheDocument();
	});

	it('swaps the statement for the question on Correct, focused, and back on Cancel', async () => {
		const { onRecord } = await setup({
			outcome: 'loss',
			endedOn: '2026-08-14',
			recordedBy: 'Priya Raman',
			recordedOn: 'Nov 28'
		});
		await openCorrection();

		await expect.element(page.getByText('What happened to the pregnancy?')).toBeVisible();
		await expect.element(page.getByText('Recorded Nov 28 by Priya Raman')).not.toBeInTheDocument();
		await expect
			.element(page.getByLabelText('The pregnancy ended without a living baby'))
			.toHaveFocus();

		await page.getByRole('button', { name: 'Cancel' }).click();

		await expect
			.element(page.getByText('What happened to the pregnancy?'))
			.not.toBeInTheDocument();
		await expect.element(page.getByText('Recorded Nov 28 by Priya Raman')).toBeVisible();
		expect(onRecord).not.toHaveBeenCalled();
		// #2103: back on the opener, not on the page.
		await expect
			.element(page.getByRole('button', { name: 'Correct what was recorded' }))
			.toHaveFocus();
	});

	it('reads the statement, focused, once the question is answered', async () => {
		const { rerender } = await setup();
		await chooseAndDate('The pregnancy ended without a living baby', '8', '14', '2026');
		await page.getByRole('button', { name: 'Record this outcome' }).click();
		await rerender({
			outcome: 'loss',
			endedOn: '2026-08-14',
			recordedBy: 'Priya Raman',
			recordedOn: 'Nov 28'
		});

		await expect.element(page.getByText('Recorded Nov 28 by Priya Raman')).toBeVisible();
		expect(document.activeElement?.textContent).toContain('Recorded Nov 28 by Priya Raman');
	});

	it('asks the question again, focused, once a record is removed', async () => {
		const { rerender } = await setup({
			outcome: 'loss',
			endedOn: '2026-08-14',
			result: { kind: 'recorded', facts: {} }
		});
		await page.getByRole('button', { name: 'Remove this record' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Remove this record' }).click();
		await rerender({ outcome: undefined, endedOn: undefined });

		await expect.element(page.getByText('What happened to the pregnancy?')).toBeVisible();
		await expect.element(page.getByLabelText('A baby was born alive')).toHaveFocus();
		await expect.element(page.getByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
	});

	it('shows both acts on a recorded outcome to an Owner', async () => {
		await setup({ outcome: 'loss', endedOn: '2026-08-14' });

		await expect
			.element(page.getByRole('button', { name: 'Correct what was recorded' }))
			.toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Remove this record' })).toBeVisible();
	});
});
