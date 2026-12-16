import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import { describe, expect, it } from 'vitest';
import '#lib/styles/app.css';
import RecordFacts, { type RecordFact } from './RecordFacts.svelte';

const rich = createRawSnippet(() => ({ render: () => '<span>37 weeks over a line</span>' }));

function setup(facts: RecordFact[]) {
	return render(RecordFacts, { facts });
}

describe('RecordFacts', () => {
	it('draws each fact with its label and its value', async () => {
		await setup([
			{ label: 'Care', value: 'Active' },
			{ label: 'Doulas', value: 'Priya Raman, Bo Ng', isGrowing: true }
		]);

		await expect.element(page.getByText('Care', { exact: true })).toBeVisible();
		await expect.element(page.getByText('Active')).toBeVisible();
		await expect.element(page.getByText('Priya Raman, Bo Ng')).toBeVisible();
	});

	it('starts a value with its own words, so a match on its start still finds it', async () => {
		await setup([{ label: 'Doulas', names: ['No Doula yet'] }]);

		const value = page.getByRole('definition').element();

		expect(value.textContent).toMatch(/^No Doula yet/);
	});

	it('draws a day as a time, with its lighter words after it', async () => {
		await setup([{ label: 'Born', value: 'Aug 14, 2026', datetime: '2026-08-14', more: '3 weeks postpartum' }]);

		await expect.element(page.getByText('3 weeks postpartum')).toBeVisible();
		await expect.element(page.getByText('Aug 14, 2026')).toHaveAttribute('datetime', '2026-08-14');
	});

	it('draws a day as a time with nothing after it', async () => {
		await setup([{ label: 'Born', value: 'Aug 14, 2026', datetime: '2026-08-14' }]);

		await expect.element(page.getByText('Aug 14, 2026')).toHaveAttribute('datetime', '2026-08-14');
	});

	it('draws lighter words after a plain value', async () => {
		await setup([{ label: 'Due', value: 'Mar 1, 2027', more: '37 weeks' }]);

		await expect.element(page.getByText('Mar 1, 2027')).toBeVisible();
		await expect.element(page.getByText('37 weeks')).toBeVisible();
	});

	it('draws the acts that change a fact after it', async () => {
		const acts = createRawSnippet(() => ({ render: () => '<button type="button">End care</button>' }));
		await setup([{ label: 'Care', value: 'Active', acts }]);

		await expect.element(page.getByText('Active')).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'End care' })).toBeVisible();
	});

	it('draws a list of names comma-joined, each kept whole, with its acts beside them when they fit', async () => {
		await page.viewport(1920, 900);
		const acts = createRawSnippet(() => ({ render: () => '<button type="button">Change</button>' }));
		const { container } = await setup([{ label: 'Doulas', names: ['Bethany Kroll', 'Priya Raman'], isGrowing: true, acts }]);

		await expect.element(page.getByText('Bethany Kroll')).toBeVisible();
		await expect.element(page.getByText('Priya Raman')).toBeVisible();
		expect(container.querySelector('dd')?.textContent).toContain('Bethany Kroll, Priya Raman');
		expect(container.querySelectorAll('.name')).toHaveLength(2);
		const names = container.querySelector(':scope dd > span')!.getBoundingClientRect();
		const act = container.querySelector('button')!.getBoundingClientRect();
		expect(act.top).toBeLessThan(names.bottom);
		expect(act.left).toBeGreaterThanOrEqual(names.right);
	});

	it('drops the acts under a list of names when they do not fit beside it', async () => {
		await page.viewport(320, 700);
		const acts = createRawSnippet(() => ({ render: () => '<button type="button">Put me on this work</button>' }));
		const { container } = await setup([{ label: 'Doula', names: ['Marisol Terrazas', 'Lena Vasquez'], isGrowing: true, acts }]);

		const names = container.querySelector(':scope dd > span')!.getBoundingClientRect();
		const act = container.querySelector('button')!.getBoundingClientRect();
		expect(act.top).toBeGreaterThanOrEqual(names.bottom);
	});

	it('draws a richer cell in place of a value', async () => {
		await setup([{ label: 'Pregnancy', rich, isWide: true }]);

		await expect.element(page.getByText('37 weeks over a line')).toBeVisible();
	});
});

describe('RecordFacts, with no visible label (ADR-0077)', () => {
	it('draws an icon and the value, and still names the fact for a screen reader', async () => {
		await setup([{ label: 'Visit', icon: 'calendar-blank', value: 'Today, 5:30pm' }]);

		await expect.element(page.getByText('Today, 5:30pm')).toBeVisible();
		await expect.element(page.getByText('Visit', { exact: true })).toBeInTheDocument();
		expect(page.getByText('Visit', { exact: true }).element().getBoundingClientRect().width).toBeLessThanOrEqual(1);
	});

	it('draws a label over the value where the fact has no icon', async () => {
		await setup([{ label: 'Due', value: 'Jan 4' }]);

		await expect.element(page.getByText('Due', { exact: true })).toBeVisible();
	});

	it('makes the value a link whose name says what it is', async () => {
		await setup([{ label: 'Phone', icon: 'phone-call', value: '(585) 555-0142', href: 'tel:+15855550142' }]);

		await expect
			.element(page.getByRole('link', { name: 'Phone: (585) 555-0142' }))
			.toHaveAttribute('href', 'tel:+15855550142');
		await expect.element(page.getByText('(585) 555-0142')).toBeVisible();
	});

	it('leaves a link whose value already begins with its label to read as its own words', async () => {
		await setup([{ label: 'Contract', icon: 'signature', value: 'Contract, signed Oct 21', href: '/contract' }]);

		await expect
			.element(page.getByRole('link', { name: 'Contract, signed Oct 21' }))
			.toHaveAttribute('href', '/contract');
	});

	it('draws a small avatar in front of a value in place of an icon', async () => {
		const lead = createRawSnippet(() => ({ render: () => '<span data-testid="face">PR</span>' }));
		await setup([{ label: 'Doula', lead, value: 'Priya' }]);

		await expect.element(page.getByTestId('face')).toBeVisible();
		await expect.element(page.getByText('Doula', { exact: true })).toBeInTheDocument();
	});

	it.each([
		['attention', '--color-warning'],
		['overdue', '--color-error']
	] as const)('draws the %s tone in its own color and in semibold, not in color alone', async (tone, token) => {
		await setup([{ label: 'Owed', icon: 'receipt', value: '$750.00', tone }, { label: 'Plain', value: 'Quiet' }]);

		const value = page.getByText('$750.00').element();
		const probe = document.createElement('span');
		probe.style.color = `var(${token})`;
		document.body.append(probe);
		expect(getComputedStyle(value).color).toBe(getComputedStyle(probe).color);
		probe.remove();
		expect(Number(getComputedStyle(value).fontWeight)).toBeGreaterThanOrEqual(600);
		expect(getComputedStyle(page.getByText('Quiet').element()).color).not.toBe(getComputedStyle(value).color);
	});

	it('stacks the facts in a tinted card with no edge', async () => {
		const { container } = await render(RecordFacts, {
			facts: [
				{ label: 'Phone', icon: 'phone-call', value: '(585) 555-0142' },
				{ label: 'Visit', icon: 'calendar-blank', value: 'Dec 18, 10:00am' }
			],
			arrangement: 'card'
		});

		const card = getComputedStyle(container.querySelector('.card')!);
		expect(card.borderTopWidth).toBe('0px');
		expect(card.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
		const first = page.getByText('(585) 555-0142').element().getBoundingClientRect();
		const second = page.getByText('Dec 18, 10:00am').element().getBoundingClientRect();
		expect(second.top).toBeGreaterThanOrEqual(first.bottom);
	});

	it('keeps a long value inside its card at a phone width', async () => {
		await page.viewport(320, 700);
		const { container } = await render(RecordFacts, {
			facts: [{ label: 'Address', icon: 'tag', value: '418-A Meigsmeigsmeigsmeigsmeigsmeigsmeigsmeigs Street, Rochester' }],
			arrangement: 'card'
		});

		const card = container.querySelector('.card')!.getBoundingClientRect();
		const value = page.getByText(/Meigs/).element().getBoundingClientRect();
		expect(value.right).toBeLessThanOrEqual(card.right);
	});
});

describe('RecordFacts, a card with quiet facts', () => {
	// jscpd:ignore-start -- the style-guide page shows the same facts
	const facts: RecordFact[] = [
		{ label: 'Visit', icon: 'calendar-blank', value: 'Dec 18, 10:00am', href: '#visits' },
		{ label: 'Offers', icon: 'handshake', value: 'Offers, none open', href: '#offers', isQuiet: true },
		{ label: 'Payer', icon: 'credit-card', value: 'Payer, private pay', href: '#payer', isQuiet: true }
	];
	// jscpd:ignore-end

	it('holds the quiet facts behind one More, closed, and still links them', async () => {
		const { container } = await render(RecordFacts, { facts, arrangement: 'card' });

		const more = container.querySelector('details')!;
		expect(more.open).toBe(false);
		await expect.element(page.getByText('More', { exact: true })).toBeVisible();
		expect(page.getByRole('link', { name: /^Offers/ }).elements()).toHaveLength(0);

		await page.getByText('More', { exact: true }).click();

		await expect.element(page.getByRole('link', { name: /^Offers/ })).toHaveAttribute('href', '#offers');
		await expect.element(page.getByRole('link', { name: /^Payer/ })).toBeVisible();
	});

	it('keeps the label over a quiet value that has no icon', async () => {
		await render(RecordFacts, {
			facts: [facts[0]!, { label: 'Balance', value: 'None', isQuiet: true }],
			arrangement: 'card'
		});

		await page.getByText('More', { exact: true }).click();

		await expect.element(page.getByText('Balance', { exact: true })).toBeVisible();
	});

	it('draws no More where no fact is quiet', async () => {
		await render(RecordFacts, { facts: facts.slice(0, 1), arrangement: 'card' });

		expect(page.getByText('More', { exact: true }).elements()).toHaveLength(0);
	});

	it('draws a quiet fact in a row with no More, since only a card holds them back', async () => {
		await render(RecordFacts, { facts });

		expect(page.getByText('More', { exact: true }).elements()).toHaveLength(0);
		await expect.element(page.getByRole('link', { name: /^Offers/ })).toBeVisible();
	});

	it('draws a link in the card as ink, underlined', async () => {
		await render(RecordFacts, { facts: facts.slice(0, 1), arrangement: 'card' });

		const link = getComputedStyle(page.getByRole('link', { name: /^Visit/ }).element());
		expect(link.textDecorationLine).toBe('underline');
		const ink = document.createElement('span');
		ink.style.color = 'var(--color-on-surface)';
		document.body.append(ink);
		expect(link.color).toBe(getComputedStyle(ink).color);
		ink.remove();
	});
});

const headerFacts =(doulas: string): RecordFact[] => [
	{ label: 'Care', value: 'Birth, Active' },
	{ label: 'Doula', value: doulas, isGrowing: true },
	{ label: 'Owed', value: '$750.00' },
	{ label: 'Client since', value: 'Sep 2024' }
];

async function setupInFrame(width: number, facts: RecordFact[], isPacked: boolean) {
	await page.viewport(1920, 900);
	const frame = document.createElement('div');
	frame.style.inlineSize = `${width}px`;
	document.body.append(frame);
	await render(RecordFacts, { props: { facts, isPacked }, target: frame });
	const box = (role: 'term' | 'definition', index: number) => page.getByRole(role).nth(index).element().getBoundingClientRect();
	return { frame, box };
}

describe('RecordFacts, packed (#3213)', () => {
	it('keeps the fact after a list of names beside it in a strip as wide as a page', async () => {
		const { frame, box } = await setupInFrame(1800, headerFacts('Priya Raman'), true);

		const names = page.getByText('Priya Raman').element().getBoundingClientRect();
		const owed = box('term', 2);
		expect(owed.top).toBe(box('term', 0).top);
		expect(owed.left - names.right).toBeLessThan(100);
		frame.remove();
	});

	it('lets a list of names take the room the others leave when the strip is not packed', async () => {
		const { frame, box } = await setupInFrame(1800, headerFacts('Priya Raman'), false);

		const names = page.getByText('Priya Raman').element().getBoundingClientRect();
		expect(box('term', 2).left - names.right).toBeGreaterThan(1000);
		frame.remove();
	});

	it('wraps a long list of names inside its cell at a phone width', async () => {
		const { frame, box } = await setupInFrame(320, headerFacts('Marisol Terrazas and Lena Vasquez'), true);

		const doula = box('definition', 1);
		expect(doula.right).toBeLessThanOrEqual(frame.getBoundingClientRect().right);
		expect(doula.height).toBeGreaterThan(box('definition', 0).height);
		frame.remove();
	});

	it('wraps a long list of names inside its cell, not onto a row of its own, where the row is short', async () => {
		const { frame, box } = await setupInFrame(600, headerFacts('Marisol Terrazas, Lena Vasquez and Priya Raman'), true);

		expect(box('term', 3).top).toBe(box('term', 0).top);
		expect(box('definition', 1).height).toBeGreaterThan(box('definition', 0).height);
		frame.remove();
	});
});
