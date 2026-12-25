import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import OfferInbox from './OfferInbox.svelte';
import { formatInstantWithClock } from '#lib/dates.js';
import type { Offer, OfferAnswer, OfferDecision } from '#lib/offer.js';

const openOffer: Offer = {
	offerId: 'offer-1',
	state: 'offered',
	clientFirstInitial: 'R',
	clientArea: 'North side',
	dueDate: '2027-01-04',
	amountCents: 45_000,
	terms: 'Two prenatal visits, on call from 38 weeks.',
	employmentType: 'contractor',
	offeredAt: '2026-08-01T00:00:00Z',
	expiresAt: '2026-08-08T00:00:00Z',
	getsWork: 'first_yes',
	isFamilyPick: false,
	isShown: false
};
const sent = formatInstantWithClock(openOffer.offeredAt, 'America/New_York');

async function setup(
	offers: Offer[] = [],
	onDecide: (offerId: string, action: OfferAnswer) => Promise<OfferDecision> = vi
		.fn()
		.mockImplementation(async (offerId: string, action: OfferAnswer) => ({
			offerId,
			state: ({ accept: 'accepted', available: 'available', decline: 'declined' } as const)[action]
		}))
) {
	const { container } = await render(OfferInbox, {
		timeZone: 'America/New_York',
		offers,
		onDecide,
		practiceName: 'Rooted Birth Collective',
		engagementHref: (engagementId: string) => `/engagements/${engagementId}`
	});
	return { container, onDecide };
}

// "Accept"/"Decline" alone doesn't say which Offer they answer (#515); the
// distinguishing name is a sibling joined by aria-describedby, the same
// pattern the Edit link fix (#513) and CheckAnswers' Change links use, so
// no accessible query names it directly.
function describedByText(container: HTMLElement, button: ReturnType<typeof page.getByRole>): string {
	const describedBy = button.element().getAttribute('aria-describedby') ?? '';
	return container.querySelector(`#${describedBy}`)?.textContent ?? '';
}

describe('OfferInbox.svelte', () => {
	it('says so when she has no offers', async () => {
		await setup();

		await expect.element(page.getByText('You have no offers.')).toBeVisible();
	});

	it('shows the four decidable facts and the terms', async () => {
		await setup([openOffer]);

		await expect.element(page.getByText('R', { exact: true })).toBeVisible();
		// exact: true -- #515's hidden "North side, due Jan 4, 2027" sibling
		// (naming the Accept/Decline buttons) otherwise substring-matches too.
		await expect.element(page.getByText('North side', { exact: true })).toBeVisible();
		// #2236: the product's own date format, not the stored 2027-01-04.
		await expect.element(page.getByText('Jan 4, 2027', { exact: true })).toBeVisible();
		await expect.element(page.getByText('$450.00')).toBeVisible();
		await expect.element(page.getByText('Two prenatal visits, on call from 38 weeks.')).toBeVisible();
	});

	it('leaves the terms row out when the Offer carries none', async () => {
		await setup([{ ...openOffer, terms: undefined }]);

		expect(page.getByText('Terms').elements()).toHaveLength(0);
	});

	it('says an employee Offer carries no fee', async () => {
		await setup([{ ...openOffer, amountCents: undefined, employmentType: 'employee' }]);

		await expect.element(page.getByText('No fee')).toBeVisible();
	});

	it('calls onDecide with accept', async () => {
		const { onDecide } = await setup([openOffer]);

		await page.getByRole('button', { name: 'Accept' }).click();

		expect(onDecide).toHaveBeenCalledWith('offer-1', 'accept', undefined);
	});

	// #2268: declining is final, so it is confirmed first.
	it('asks before it declines, and declines on the confirm', async () => {
		const { onDecide } = await setup([openOffer]);

		await page.getByRole('button', { name: 'Decline' }).click();
		await expect.element(page.getByRole('heading', { name: 'Decline this offer?' })).toBeVisible();
		await expect
			.element(page.getByText("You can't undo this. Rooted Birth Collective can send you a new offer later."))
			.toBeVisible();
		expect(onDecide).not.toHaveBeenCalled();

		await page.getByRole('button', { name: 'Decline offer' }).click();

		expect(onDecide).toHaveBeenCalledWith('offer-1', 'decline', undefined);
		const status = page.getByRole('status');
		await expect.element(status).toHaveTextContent('Offer declined, visible to Rooted Birth Collective');
		await expect.element(status).toHaveFocus();
	});

	it('sends the reason, and keeps it for another try when the answer fails', async () => {
		const onDecide = vi
			.fn()
			.mockRejectedValueOnce(new Error("We couldn't reach the service. Try again."))
			.mockResolvedValue({ offerId: 'offer-1', state: 'declined' });
		await setup([openOffer], onDecide);
		const decline = page.getByRole('button', { name: 'Decline', exact: true });
		const reason = page.getByLabelText('Reason (optional)');

		await decline.click();
		await reason.fill('I am away that week');
		await page.getByRole('button', { name: 'Decline offer' }).click();
		await expect.element(page.getByText("We couldn't reach the service. Try again.")).toBeVisible();

		await decline.click();
		await expect.element(reason).toHaveValue('I am away that week');
		await page.getByRole('button', { name: 'Decline offer' }).click();

		await vi.waitFor(() => expect(onDecide).toHaveBeenCalledTimes(2));
		expect(onDecide).toHaveBeenLastCalledWith('offer-1', 'decline', 'I am away that week');
		await expect.element(page.getByRole('status')).toHaveFocus();
	});

	it("starts another Offer's decline with no reason", async () => {
		await setup([openOffer, { ...openOffer, offerId: 'offer-2' }]);
		const reason = page.getByLabelText('Reason (optional)');

		await page.getByRole('button', { name: 'Decline', exact: true }).first().click();
		await reason.fill('I am away that week');
		await page.getByRole('button', { name: 'Keep the offer' }).click();
		await page.getByRole('button', { name: 'Decline', exact: true }).nth(1).click();

		await expect.element(reason).toHaveValue('');
	});

	it('keeps the offer when she backs out of declining', async () => {
		const { onDecide } = await setup([openOffer]);

		await page.getByRole('button', { name: 'Decline' }).click();
		await page.getByRole('button', { name: 'Keep the offer' }).click();

		expect(onDecide).not.toHaveBeenCalled();
		await expect.element(page.getByRole('button', { name: 'Decline', exact: true })).toBeVisible();
	});

	it('says the work is hers on an accept, and links to it', async () => {
		const onDecide = vi.fn().mockResolvedValue({
			offerId: 'offer-1',
			state: 'accepted',
			engagementId: 'eng-1',
			engagementKind: 'birth',
			clientName: 'Adaeze Nwosu'
		});
		await setup([openOffer], onDecide);

		await page.getByRole('button', { name: 'Accept' }).click();

		const status = page.getByRole('status');
		await expect.element(status).toHaveTextContent("Offer accepted, Adaeze Nwosu's birth");
		await expect.element(status).toHaveFocus();
		await expect
			.element(page.getByRole('link', { name: "Open Adaeze Nwosu's birth" }))
			.toHaveAttribute('href', '/engagements/eng-1');
	});

	it('names the Accept and Decline buttons by which Offer they answer', async () => {
		const other: Offer = { ...openOffer, offerId: 'offer-2', clientArea: 'South side', dueDate: '2027-02-10' };
		const { container } = await setup([openOffer, other]);

		const accepts = page.getByRole('button', { name: 'Accept' });
		expect(describedByText(container, accepts.first())).toBe(`North side, due Jan 4, 2027, sent ${sent}`);
		expect(describedByText(container, accepts.nth(1))).toBe(`South side, due Feb 10, 2027, sent ${sent}`);

		const declines = page.getByRole('button', { name: 'Decline' });
		expect(describedByText(container, declines.first())).toBe(`North side, due Jan 4, 2027, sent ${sent}`);
	});

	// #2389: two employee Offers from erased Clients have no area, due date
	// or fee to tell them apart, so the minute each was sent does.
	it('names two fee-less Offers from erased Clients apart by when each was sent', async () => {
		const erased = { ...openOffer, clientFirstInitial: '', clientArea: '', dueDate: '', amountCents: undefined };
		const { container } = await setup([
			erased,
			{ ...erased, offerId: 'offer-2', offeredAt: '2026-08-03T15:30:00Z' }
		]);

		const descriptions = [
			...page.getByRole('button', { name: 'Accept' }).all(),
			...page.getByRole('button', { name: 'Decline' }).all()
		].map((button) => describedByText(container, button));
		expect(descriptions[0]).toBe(`Sent ${sent}`);
		expect(descriptions[1]).toBe(`Sent ${formatInstantWithClock('2026-08-03T15:30:00Z', 'America/New_York')}`);
		expect(descriptions[0]).not.toBe(descriptions[1]);
		expect(descriptions[2]).not.toBe(descriptions[3]);
	});

	it('leaves out the Client rows on an open Offer whose Client is erased, and names it by when it was sent', async () => {
		const { container } = await setup([{ ...openOffer, clientFirstInitial: '', clientArea: '', dueDate: '' }]);

		expect(page.getByText('Area').elements()).toHaveLength(0);
		expect(page.getByText('Due date').elements()).toHaveLength(0);
		expect(describedByText(container, page.getByRole('button', { name: 'Accept' }))).toBe(`Sent ${sent}`);
	});

	it('offers no decision on an Offer that is already closed', async () => {
		await setup([{ ...openOffer, state: 'superseded', decidedAt: '2026-08-02T00:00:00Z' }]);

		await expect.element(page.getByText('Taken by someone else')).toBeVisible();
		expect(page.getByRole('button').elements()).toHaveLength(0);
	});

	it('shows the error when onDecide throws', async () => {
		const onDecide = vi.fn().mockRejectedValue(new Error('that offer is no longer open'));
		await setup([openOffer], onDecide);

		await page.getByRole('button', { name: 'Accept' }).click();

		await expect.element(page.getByText('that offer is no longer open')).toBeVisible();
	});

	it('falls back to a generic message when onDecide rejects with a non-Error', async () => {
		const onDecide = vi.fn().mockRejectedValue('boom');
		await setup([openOffer], onDecide);

		await page.getByRole('button', { name: 'Accept' }).click();

		await expect.element(page.getByText("We couldn't answer this offer. Try again.")).toBeVisible();
	});
});

describe('work the family picks a Doula for (#4289)', () => {
	const asked: Offer = { ...openOffer, getsWork: 'family_pick', familyDecidesBy: '2026-08-05' };
	const yes: Offer = { ...asked, state: 'available', availableOn: '2026-08-02' };

	it('says who gets the work and both days, and takes a yes', async () => {
		const { container, onDecide } = await setup([asked]);
		expect(container.textContent).toMatch(/Who gets it\s*The Doula the family picks/);
		expect(container.textContent).toMatch(/Answer by\s*Aug 5, 2026/);
		expect(container.textContent).toMatch(/Family decides by\s*Aug 5, 2026/);
		expect(page.getByRole('button', { name: 'Accept' }).elements()).toHaveLength(0);
		await page.getByRole('button', { name: "I'm available" }).click();
		expect(onDecide).toHaveBeenCalledWith('offer-1', 'available', undefined);
		await expect.element(page.getByText('Available, visible to Rooted Birth Collective')).toBeVisible();
	});

	it('takes a yes back with a title and two buttons, and asks for no reason', async () => {
		const { container, onDecide } = await setup([yes]);
		await expect.element(page.getByText('Available, not booked')).toBeVisible();
		expect(container.textContent).toMatch(/You said yes\s*Aug 2, 2026/);

		await page.getByRole('button', { name: 'No longer available' }).click();
		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect.element(page.getByRole('button', { name: 'No longer available' })).toHaveFocus();
		expect(onDecide).not.toHaveBeenCalled();

		await page.getByRole('button', { name: 'No longer available' }).click();
		expect(page.getByRole('textbox').elements()).toHaveLength(0);
		await page.getByRole('button', { name: 'No longer available' }).click();
		expect(onDecide).toHaveBeenCalledWith('offer-1', 'decline', undefined);
		await expect.element(page.getByText('No longer available, visible to Rooted Birth Collective')).toBeVisible();
	});

	it('leaves out the day of a yes it was not given', async () => {
		const { container } = await setup([{ ...yes, availableOn: undefined }]);

		expect(container.textContent).not.toContain('You said yes');
	});
});

async function setupGroup(offers: Offer[]) {
	await render(OfferInbox, {
		timeZone: 'America/New_York',
		offers,
		onDecide: vi.fn(),
		practiceName: 'Rooted Birth Collective',
		engagementHref: () => '#',
		groupHeading: 'To answer'
	});
}

describe('as one group of a page (#4359)', () => {
	it('heads the list, with the day and time each answer is due', async () => {
		await setupGroup([openOffer]);

		await expect.element(page.getByRole('region', { name: 'To answer' })).toBeVisible();
		await expect.element(page.getByText(formatInstantWithClock(openOffer.expiresAt, 'America/New_York'))).toBeVisible();
	});

	it('leaves off the badge that would repeat the heading (#4360)', async () => {
		await setupGroup([openOffer]);

		await expect.element(page.getByText('Awaiting a decision')).not.toBeInTheDocument();
	});

	it('keeps the badge on a yes not yet booked, which the heading does not say', async () => {
		await setupGroup([{ ...openOffer, state: 'available', getsWork: 'family_pick' }]);

		await expect.element(page.getByText('Available, not booked')).toBeVisible();
	});

	it('draws nothing with no Offer', async () => {
		await setupGroup([]);

		await expect.element(page.getByRole('heading')).not.toBeInTheDocument();
		await expect.element(page.getByText('You have no offers.')).not.toBeInTheDocument();
	});
});
