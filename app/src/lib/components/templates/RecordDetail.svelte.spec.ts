import { createRawSnippet } from 'svelte';
import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { expectPageFrame } from '#testing/pageFrame.js';
import { componentOf } from '#testing/componentOf.js';
import RecordDetail from './RecordDetail.svelte';
import type { Properties } from './RecordDetail.types.js';
// The loading Skeleton reserves space with `var(--text-body-size)`, which
// only exists once the tokens are loaded -- the real app loads them in the
// root layout. See practice-landing.svelte.spec.ts's identical import.
import '#lib/styles/app.css';

function textSnippet(text: string) {
	return createRawSnippet(() => ({ render: () => `<p>${text}</p>` }));
}

type SetupOptions = Partial<Properties>;

async function setup(overrides: SetupOptions = {}) {
	return render(componentOf<Properties>(RecordDetail), {
		title: 'Ada Lovelace',
		sections: [
			{ heading: 'Visits', content: textSnippet('Three visits booked') },
			{ heading: 'Invoices', content: textSnippet('One invoice outstanding') }
		],
		...overrides
	});
}

describe('RecordDetail.svelte', () => {
	it('renders the title as the page h1', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Ada Lovelace' })).toBeVisible();
	});

	it('renders every section as an h2 with its content, in order', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 2, name: 'Visits' })).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoices' })).toBeVisible();

		const visits = page.getByRole('heading', { level: 2, name: 'Visits' }).element();
		const invoices = page.getByRole('heading', { level: 2, name: 'Invoices' }).element();
		expect(visits.compareDocumentPosition(invoices) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

		await expect.element(page.getByText('Three visits booked')).toBeVisible();
	});

	it('labels each section as a landmark region named for its heading (#507)', async () => {
		await setup();

		await expect.element(page.getByRole('region', { name: 'Visits' })).toBeVisible();
		await expect.element(page.getByRole('region', { name: 'Invoices' })).toBeVisible();
	});

	it('renders a variable number of sections, including none', async () => {
		const { container } = await setup({ sections: [] });

		expect(container.querySelectorAll('section')).toHaveLength(0);
		await expect.element(page.getByRole('heading', { level: 1, name: 'Ada Lovelace' })).toBeVisible();
	});

	it('renders the back link above the outcome and the title (#1998)', async () => {
		await setup({ backHref: '/practices/p1/clients', backLabel: 'Clients', outcome: 'Work with Ada started.' });

		const back = page.getByRole('link', { name: 'Clients' });
		await expect.element(back).toBeVisible();
		await expect.element(back).toHaveAttribute('href', '/practices/p1/clients');
		const outcome = page.getByRole('status').element();
		const title = page.getByRole('heading', { level: 1, name: 'Ada Lovelace' }).element();
		expect(back.element().compareDocumentPosition(outcome) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(back.element().compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('draws no back link when none is given', async () => {
		const { container } = await setup();

		expect(container.querySelector('.back')).toBeNull();
	});

	it('omits the summary and the actions when neither is given', async () => {
		await setup();

		await expect.element(page.getByText('Due Mar 4')).not.toBeInTheDocument();
		await expect.element(page.getByText('Edit')).not.toBeInTheDocument();
	});

	it('renders the summary between the title and the first section', async () => {
		await setup({ summary: textSnippet('Due Mar 4') });

		const title = page.getByRole('heading', { level: 1, name: 'Ada Lovelace' }).element();
		const summary = page.getByText('Due Mar 4').element();
		const firstSection = page.getByRole('heading', { level: 2, name: 'Visits' }).element();

		expect(title.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
		expect(
			summary.compareDocumentPosition(firstSection) & Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
	});

	// #1611: GOV.UK puts a notification banner immediately before the h1.
	// #1710: as a status, focused on arrival.
	it('renders the outcome before the title, as a status that takes focus', async () => {
		await setup({ outcome: 'Work with Ada started.' });

		const status = page.getByRole('status').filter({ hasText: 'Work with Ada started.' });
		await expect.element(status).toBeVisible();
		await expect.element(status).toHaveFocus();
		const title = page.getByRole('heading', { level: 1, name: 'Ada Lovelace' }).element();
		expect(status.element().compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('renders the actions alongside the title', async () => {
		await setup({ actions: textSnippet('Edit') });

		await expect.element(page.getByText('Edit')).toBeVisible();
	});

	it('owns the page frame and renders no chrome', async () => {
		const { container } = await setup();

		expectPageFrame(container, 'none');
	});

	it('gives every section an anchor id derived from its heading', async () => {
		const { container } = await setup({
			sections: [{ heading: 'Birth Plan', content: textSnippet('Signed') }]
		});

		expect(container.querySelector('section')).toHaveAttribute('id', 'birth-plan');
	});

	it('draws the back link, the title and a skeleton while loading, instead of the record (#480, #2248)', async () => {
		const { container } = await setup({
			read: { status: 'loading', label: 'Loading the care' },
			backHref: '/clients',
			backLabel: 'Clients'
		});

		expect(container.querySelector('center-l')).toHaveAttribute('max', 'none');
		await expect
			.element(page.getByRole('status', { name: 'Loading the care' }))
			.toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Clients' })).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 1, name: 'Ada Lovelace' })).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 2, name: 'Invoices' })).toBeVisible();
		await expect.element(page.getByText('Three visits booked')).not.toBeInTheDocument();
		expect(page.getByRole('status').all()).toHaveLength(1);
	});

	it('draws one block of bars while loading a record that names no sections yet', async () => {
		await setup({ read: { status: 'loading', label: 'Loading the request' }, sections: [] });

		await expect.element(page.getByRole('status', { name: 'Loading the request' })).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 2 })).not.toBeInTheDocument();
	});

	it('holds a heading-shaped bar, not an empty heading, while a title that is the data loads (#2248)', async () => {
		await setup({ title: '', read: { status: 'loading', label: 'Loading the Client' } });

		await expect.element(page.getByRole('heading', { level: 1 })).not.toBeInTheDocument();
		expect(page.getByRole('status').all()).toHaveLength(1);
	});

	// #2251: a SummaryList summary has a shape the route knows before its
	// data, so a card of its rows holds the summary's place. Case 2 of the
	// querySelector exception: the card is hidden from assistive technology,
	// since the section Skeleton already says the record is loading.
	it('holds a card of the summary rows a route names while loading (#2251)', async () => {
		const { container } = await setup({
			read: { status: 'loading', label: 'Loading the Staff member' },
			summaryRows: [
				{ label: 'Email address', value: 'given.family@example.com' },
				{ label: 'Roles', value: 'Doula', action: 'Change' },
				{ label: 'Works from', value: ['New York', 'Last confirmed'] }
			]
		});

		const card = container.querySelector(':scope .summary[aria-hidden="true"] dl')!;
		expect([...card.querySelectorAll('dt')].map((term) => term.textContent)).toEqual([
			'Email address',
			'Roles',
			'Works from'
		]);
		expect(card.querySelectorAll('.action')).toHaveLength(1);
		expect(card.querySelectorAll('.value-placeholder')).toHaveLength(4);
		expect(page.getByRole('status').all()).toHaveLength(1);
	});

	// Case 2 of the querySelector exception, as above.
	it('holds the line of links a summary has under its card while loading (#2258)', async () => {
		const { container } = await setup({
			read: { status: 'loading', label: 'Loading the care' },
			summaryRows: [{ label: 'Care', value: 'Birth' }],
			summaryLinks: ['View Client']
		});

		expect(container.querySelector(':scope .summary .summary-links')?.textContent).toBe('View Client');
		expect(page.getByRole('link').all()).toHaveLength(0);
	});

	it('holds no summary card while loading a record that names no summary rows (#2251)', async () => {
		const { container } = await setup({ read: { status: 'loading', label: 'Loading the Client' }, summary: textSnippet('Due Mar 4') });

		expect(container.querySelector('.summary')).toBeNull();
	});

	// Case 2 of the querySelector exception: a box with no role, holding a line.
	it('holds the Back link line while loading a record whose Back link is its own data (#2251)', async () => {
		const { container } = await setup({ read: { status: 'loading', label: 'Loading your account' }, isBackPending: true });

		expect(container.querySelector('.back-placeholder')).not.toBeNull();
		expect(page.getByRole('link').all()).toHaveLength(0);
	});

	it('draws the actions a route says do not wait on its record, beside a title bar, while loading (#2251)', async () => {
		await setup({
			title: '',
			read: { status: 'loading', label: 'Loading the Staff member' },
			loadingActions: createRawSnippet(() => ({ render: () => '<a href="/recovery">Send a recovery code</a>' }))
		});

		await expect.element(page.getByRole('link', { name: 'Send a recovery code' })).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 1 })).not.toBeInTheDocument();
	});

	it('draws the actions beside a known title while loading', async () => {
		await setup({
			read: { status: 'loading', label: 'Loading the Staff member' },
			loadingActions: createRawSnippet(() => ({ render: () => '<a href="/recovery">Send a recovery code</a>' }))
		});

		await expect.element(page.getByRole('heading', { level: 1, name: 'Ada Lovelace' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Send a recovery code' })).toBeVisible();
	});

	const recordLine = createRawSnippet(() => ({ render: () => '<a href="/clients/ada">Ada\'s Client record</a>' }));
	const longMove = createRawSnippet(() => ({ render: () => '<a href="#messages">Message the Client about the birth</a>' }));

	it('keeps the line under the name, above the actions when they wrap (#3210)', async () => {
		await page.viewport(320, 700);
		await setup({ underTitle: recordLine, actions: longMove });

		const name = page.getByRole('heading', { level: 1, name: 'Ada Lovelace' }).element().getBoundingClientRect();
		const line = page.getByRole('link', { name: "Ada's Client record" }).element().getBoundingClientRect();
		const move = page.getByRole('link', { name: 'Message the Client about the birth' }).element().getBoundingClientRect();
		expect(line.top).toBeGreaterThanOrEqual(name.bottom);
		expect(move.top).toBeGreaterThanOrEqual(line.bottom);
	});

	it('draws no line under the name when none is given', async () => {
		await setup();

		await expect.element(page.getByRole('heading', { level: 1, name: 'Ada Lovelace' })).toBeVisible();
		expect(page.getByRole('link').all()).toHaveLength(0);
	});

	// Case 2 of the querySelector exception: a held line with nothing announced.
	it.each([
		['beside the actions', true],
		['with no actions', false]
	])('holds the line under the name while loading, %s (#3210)', async (_, hasActions) => {
		const { container } = await setup({
			title: '',
			pendingUnderTitle: "Given's Client record",
			read: { status: 'loading', label: 'Loading the care' },
			...(hasActions && { loadingActions: longMove })
		});

		expect(container.querySelector(':scope .title-with-line .action-placeholder')?.textContent).toBe("Given's Client record");
		expect(page.getByRole('link', { name: "Given's Client record" }).all()).toHaveLength(0);
	});

	it('keeps the Back link above the Notice when the whole read fails (#2754)', async () => {
		await setup({ backHref: '/clients', backLabel: 'Clients', read: { status: 'failed', message: "We couldn't load this Client." } });

		await expect.element(page.getByRole('link', { name: 'Clients' })).toHaveAttribute('href', '/clients');
		await expect.element(page.getByText("We couldn't load this Client.")).toBeVisible();
	});

	it('offers Try again on a failed read when it is given a way to read again (#2754)', async () => {
		const onRetry = vi.fn();
		await setup({ read: { status: 'failed', message: "We couldn't load this Client." }, onRetry });

		await page.getByRole('button', { name: 'Try again' }).click();

		expect(onRetry).toHaveBeenCalledTimes(1);
	});

	it('draws no Try again on a failed read that is not given one', async () => {
		await setup({ read: { status: 'failed', message: "We couldn't load this Client." } });

		expect(page.getByRole('button').all()).toHaveLength(0);
	});

	it('draws no Back link on a failed read for a record that has none', async () => {
		await setup({ read: { status: 'failed', message: "We couldn't load this Client." } });

		expect(page.getByRole('link').all()).toHaveLength(0);
	});

	it('holds the cells a route names as bars while loading, labels hidden from a reader and a track where asked (#2754)', async () => {
		const { container } = await setup({
			title: '',
			read: { status: 'loading', label: 'Loading the Client' },
			pendingFacts: [
				{ label: 'Care', words: 'Birth, Active' },
				{ label: 'Doula', words: 'Priya "Pri" Raman & Co', isGrowing: true },
				{ label: 'Client since', words: 'Sep 2024', isWide: true, hasTrack: true }
			]
		});

		const strip = container.querySelector('.pending-facts')!;
		expect(strip).toHaveAttribute('aria-hidden', 'true');
		expect([...strip.querySelectorAll('dt')].map((term) => term.textContent)).toEqual(['Care', 'Doula', 'Client since']);
		expect([...strip.querySelectorAll('[data-words]')].map((bar) => (bar as HTMLElement).dataset.words)).toEqual([
			'Birth, Active',
			'Priya "Pri" Raman & Co',
			'Sep 2024'
		]);
		expect(strip.querySelectorAll('.pending-track')).toHaveLength(1);
		expect(strip.querySelector(':scope dd .pending-track')?.previousElementSibling).toHaveClass('value-placeholder');
	});

	it('holds the acts a landed cell draws as rows of their own, beside the value, or after the track words (#2755)', async () => {
		const { container } = await setup({
			title: '',
			read: { status: 'loading', label: 'Loading the care' },
			pendingFacts: [
				{ label: 'Care', words: 'Active', act: 'End care' },
				{ label: 'Pregnancy', before: ['37 weeks', 'On call since Dec 11'], words: 'Due Jan 1, 2027', act: 'Change', hasTrack: true },
				{ label: 'Doulas', words: 'Given Family', act: 'Change' }
			]
		});

		const strip = container.querySelector('.pending-facts')!;
		expect([...strip.querySelectorAll('[data-words]')].map((bar) => (bar as HTMLElement).dataset.words)).toEqual([
			'Active',
			'End care',
			'37 weeks',
			'On call since Dec 11',
			'Due Jan 1, 2027',
			'Change',
			'Given Family',
			'Change'
		]);
		expect(strip.querySelectorAll('.pending-act')).toHaveLength(3);
		expect(strip.querySelectorAll('.pending-track')).toHaveLength(1);
	});

	it('draws no strip while loading a record that names no cells (#2754)', async () => {
		const { container } = await setup({ read: { status: 'loading', label: 'Loading the Client' } });

		expect(container.querySelector('.pending-facts')).toBeNull();
	});

	it('reserves the page frame for a Notice on a load failure, instead of rendering the record (#480)', async () => {
		const { container } = await setup({ read: { status: 'failed', message: 'Failed to load the Engagement' } });

		expect(container.querySelector('center-l')).toHaveAttribute('max', 'none');
		await expect.element(page.getByText('Failed to load the Engagement')).toBeVisible();
		await expect.element(page.getByRole('heading', { level: 1, name: 'Ada Lovelace' })).not.toBeInTheDocument();
	});


	// #2508: a link from another screen to one section lands on it once
	// the record is drawn, not on the loading bars it arrived on.
	it('scrolls to the section the address names once the record has loaded', async () => {
		const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function noop() {});
		history.replaceState(history.state, '', '#invoices');
		try {
			const { rerender } = await setup({ read: { status: 'loading', label: 'Loading the care' } });
			expect(scrolled).not.toHaveBeenCalled();

			await rerender({ read: undefined });
			await expect.poll(() => scrolled.mock.contexts.map((element) => (element as HTMLElement).id)).toEqual(['invoices']);

			await rerender({ read: { status: 'loading', label: 'Loading the care' } });
			await rerender({ read: undefined });
			expect(scrolled).toHaveBeenCalledTimes(1);
		} finally {
			history.replaceState(history.state, '', location.pathname);
			scrolled.mockRestore();
		}
	});

	it('scrolls nowhere when the address names no section', async () => {
		const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function noop() {});
		try {
			await setup();
			await expect.element(page.getByRole('heading', { level: 2, name: 'Visits' })).toBeVisible();
			expect(scrolled).not.toHaveBeenCalled();
		} finally {
			scrolled.mockRestore();
		}
	});
});

const list = (overrides: Partial<NonNullable<SetupOptions['sectionList']>> = {}) => ({
	first: 'visits',
	backLabel: 'Ada Lovelace',
	...overrides
});

const nav = () => page.getByRole('navigation', { name: 'Ada Lovelace' });

describe('RecordDetail.svelte sectionList (#3022)', () => {
	const lineSections = [
		{
			heading: 'Visits',
			content: textSnippet('Three visits booked'),
			icon: 'calendar-blank' as const,
			state: { words: 'Visit Fri Dec 11' }
		},
		{
			heading: 'Contract',
			content: textSnippet('Draft contract'),
			icon: 'signature' as const,
			state: { words: 'Draft, not sent', tone: 'warning' as const }
		},
		{
			heading: 'Invoices',
			content: textSnippet('One invoice outstanding'),
			icon: 'receipt' as const,
			state: { words: '$400.00 overdue since Nov 1', tone: 'error' as const }
		},
		{ heading: 'Activity', content: textSnippet('Ten minutes ago') }
	];

	let frameStyle: HTMLStyleElement;
	beforeEach(() => {
		frameStyle = document.createElement('style');
		frameStyle.textContent = 'center-l { max-inline-size: none; }';
		document.head.append(frameStyle);
	});
	afterEach(() => {
		frameStyle.remove();
		scrollTo(0, 0);
	});

	function listSetup(overrides: SetupOptions = {}) {
		const { sectionList, ...rest } = overrides;
		return setup({ sections: lineSections, sectionList: sectionList ?? list(), ...rest });
	}

	async function openContractWatchingScroll(width: number) {
		await page.viewport(width, 900);
		const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function noop() {});
		onTestFinished(() => scrolled.mockRestore());
		const { rerender } = await listSetup();
		await rerender({ sectionList: list({ picked: 'contract' }) });
		return scrolled;
	}

	async function openContractScrolledPastHeader(options: SetupOptions = {}) {
		const scrolled = vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function noop() {});
		onTestFinished(() => {
			scrolled.mockRestore();
			scrollTo(0, 0);
		});
		const { rerender } = await listSetup(options);
		scrollTo(0, 400);
		await rerender({ sectionList: list({ picked: 'contract' }) });
		return scrolled;
	}

	const tall = createRawSnippet(() => ({ render: () => '<div style="block-size: 2000px"></div>' }));

	it('names a flagged line for its section and then what is wrong, and an unflagged one for its section', async () => {
		await listSetup();

		await expect.element(nav().getByRole('link', { name: 'Visits', exact: true })).toBeVisible();
		await expect.element(nav().getByRole('link', { name: 'Contract, Draft, not sent' })).toBeVisible();
		await expect.element(nav().getByRole('link', { name: 'Invoices, $400.00 overdue since Nov 1' })).toBeVisible();
		await expect.element(nav().getByRole('link', { name: 'Activity' })).toBeVisible();
		expect(nav().getByRole('link', { name: 'Contract, Draft, not sent' }).element()).toHaveAttribute(
			'href',
			'#contract'
		);
	});

	it('draws an icon on a line that has one, and no Jump to', async () => {
		const { container } = await listSetup();

		expect(container.querySelectorAll(':scope nav a > svg')).toHaveLength(3);
		await expect.element(page.getByText('Jump to')).not.toBeInTheDocument();
	});

	it('sizes the list to its widest entry, so a long section name stays on one line', async () => {
		await page.viewport(1400, 900);
		await listSetup({
			sections: [
				...lineSections,
				{ heading: 'Practice questions', content: textSnippet('Answers'), icon: 'receipt' as const, state: { words: 'Needs answers', tone: 'warning' as const } }
			]
		});

		const long = nav().getByRole('link', { name: 'Practice questions, Needs answers' }).element().getBoundingClientRect();
		const short = nav().getByRole('link', { name: 'Visits', exact: true }).element().getBoundingClientRect();
		expect(long.height).toBe(short.height);
	});

	it('draws a mark with no words on a toned line: amber triangle to act, red circle when late or unread', async () => {
		const { container } = await listSetup();

		const contract = container.querySelector(':scope nav a[href="#contract"] .line-mark');
		const invoices = container.querySelector(':scope nav a[href="#invoices"] .line-mark');
		expect(contract).toHaveAttribute('data-tone', 'warning');
		expect(invoices).toHaveAttribute('data-tone', 'error');
		expect(contract).toHaveAttribute('aria-hidden', 'true');
		expect(contract?.textContent.trim()).toBe('');
		expect(contract?.getHTML()).not.toBe(invoices?.getHTML());
		expect(container.querySelectorAll(':scope nav .line-mark')).toHaveLength(2);
		expect(container.querySelector(':scope nav a[href="#visits"]')?.textContent.trim()).toBe('Visits');
	});

	it('opens the first section on a bare address and hides the others until found', async () => {
		await page.viewport(1400, 900);
		const { container } = await listSetup();

		await expect.element(page.getByRole('heading', { level: 2, name: 'Visits' })).toBeVisible();
		await expect.element(page.getByText('Three visits booked')).toBeVisible();
		expect(container.querySelector(':scope #visits')).toHaveAttribute('data-open');
		expect(container.querySelector(':scope #contract')).toHaveAttribute('hidden', 'until-found');
		await expect.element(page.getByText('Draft contract')).not.toBeVisible();
		expect(container.querySelectorAll(':scope .split-grid[data-picked]')).toHaveLength(0);
	});

	it('names only the open section as a region, so a screen reader meets no empty ones', async () => {
		await page.viewport(1400, 900);
		await listSetup();

		await expect.element(page.getByRole('region', { name: 'Visits' })).toBeVisible();
		expect(page.getByRole('region').elements()).toHaveLength(1);
	});

	it('opens the picked section and marks its line as the current location', async () => {
		const { container } = await listSetup({ sectionList: list({ picked: 'contract' }) });

		await expect.element(page.getByText('Draft contract')).toBeVisible();
		await expect.element(page.getByText('Three visits booked')).not.toBeVisible();
		expect(container.querySelector(':scope .split-grid')).toHaveAttribute('data-picked');
		expect(container.querySelector(':scope nav a[href="#contract"]')).toHaveAttribute('aria-current', 'location');
		expect(container.querySelectorAll(':scope nav [aria-current]')).toHaveLength(1);
	});

	it('marks the first line current on a bare address while the pane is drawn', async () => {
		await page.viewport(1400, 900);
		const { container } = await listSetup();

		await expect
			.poll(() => container.querySelector(':scope nav a[href="#visits"]')?.getAttribute('aria-current'))
			.toBe('location');
	});

	it('marks no line current on a bare address when the list is the page', async () => {
		await page.viewport(400, 900);
		const { container } = await listSetup();

		await expect.element(nav().getByRole('link', { name: 'Visits', exact: true })).toBeVisible();
		await expect.poll(() => container.querySelectorAll(':scope nav [aria-current]').length).toBe(0);
	});

	it('lays the list beside the pane from a 50rem container and stacks them below it', async () => {
		await page.viewport(1400, 900);
		const wide = await listSetup();
		const navigation = wide.container.querySelector(':scope nav') as HTMLElement;
		const pane = wide.container.querySelector(':scope .pane') as HTMLElement;
		await expect
			.poll(() => pane.getBoundingClientRect().left)
			.toBeGreaterThan(navigation.getBoundingClientRect().right);
		await wide.unmount();

		await page.viewport(400, 900);
		const narrow = await listSetup();
		await expect.element(nav().getByRole('link', { name: 'Visits', exact: true })).toBeVisible();
		expect(getComputedStyle(narrow.container.querySelector(':scope .pane') as HTMLElement).display).toBe('none');
	});

	it('draws the picked section alone below that width, with a back link named for the record', async () => {
		await page.viewport(400, 900);
		const { container } = await listSetup({ sectionList: list({ picked: 'contract' }) });

		await expect.element(page.getByRole('link', { name: 'Ada Lovelace' })).toBeVisible();
		expect(getComputedStyle(container.querySelector(':scope nav') as HTMLElement).display).toBe('none');
		await expect.element(page.getByText('Draft contract')).toBeVisible();
	});

	it('draws no back link where the list sits beside the pane', async () => {
		await page.viewport(1400, 900);
		const { container } = await listSetup({ sectionList: list({ picked: 'contract' }) });

		await expect.element(page.getByText('Draft contract')).toBeVisible();
		expect(getComputedStyle(container.querySelector(':scope .split-back') as HTMLElement).display).toBe('none');
	});

	it('sends the back link to the list', async () => {
		await page.viewport(400, 900);
		const onPick = vi.fn();
		await listSetup({ sectionList: list({ picked: 'contract', onPick }) });

		await page.getByRole('link', { name: 'Ada Lovelace' }).click();

		expect(onPick).toHaveBeenCalledExactlyOnceWith(undefined);
	});

	it('clears the address hash for the back link when no route owns it', async () => {
		await page.viewport(400, 900);
		history.replaceState(history.state, '', '#contract');
		try {
			await listSetup({ sectionList: list({ picked: 'contract' }) });
			await page.getByRole('link', { name: 'Ada Lovelace' }).click();

			expect(location.hash).toBe('');
		} finally {
			history.replaceState(history.state, '', location.pathname);
		}
	});

	it('moves focus to the opened section heading when a line is picked', async () => {
		await page.viewport(1400, 900);
		const { rerender } = await listSetup();
		await expect.element(page.getByRole('heading', { level: 2, name: 'Visits' })).toBeVisible();
		expect(document.activeElement).toBe(document.body);

		await nav().getByRole('link', { name: 'Contract, Draft, not sent' }).click();
		await rerender({ sectionList: list({ picked: 'contract' }) });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Contract' })).toHaveFocus();
		history.replaceState(history.state, '', location.pathname);
	});

	it('moves no focus on arrival at a picked section', async () => {
		await page.viewport(1400, 900);
		await listSetup({ sectionList: list({ picked: 'contract' }) });

		await expect.element(page.getByText('Draft contract')).toBeVisible();
		expect(document.activeElement).toBe(document.body);
	});

	it('scrolls nothing when the opened heading is already in view', async () => {
		const scrolled = await openContractWatchingScroll(1400);
		await expect.element(page.getByRole('heading', { level: 2, name: 'Contract' })).toHaveFocus();
		expect(scrolled).not.toHaveBeenCalled();
	});

	it('scrolls the Back link to the top when the section opens alone, from any position', async () => {
		const scrolled = await openContractWatchingScroll(400);

		await expect.element(page.getByRole('heading', { level: 2, name: 'Contract' })).toHaveFocus();
		expect(scrolled.mock.contexts.some((element) => (element as HTMLElement).classList.contains('split-back'))).toBe(true);
	});

	it('brings the Back link back when the section opens alone and the page is scrolled past the header (#3232)', async () => {
		await page.viewport(400, 600);
		const scrolled = await openContractScrolledPastHeader({ summary: tall });

		await expect
			.poll(() => scrolled.mock.contexts.some((element) => (element as HTMLElement).classList.contains('split-back')))
			.toBe(true);
	});

	it('gives each section the width its pane holds, the reading measure unless it says entries', async () => {
		await page.viewport(1400, 900);
		const { container } = await listSetup({
			sections: lineSections.map((section) => (section.heading === 'Visits' ? { ...section, width: 'entries' as const } : section))
		});

		await expect.element(page.getByText('Three visits booked')).toBeVisible();
		expect(container.querySelector<HTMLElement>(':scope #visits')?.dataset.width).toBe('entries');
		expect(container.querySelector<HTMLElement>(':scope #contract')?.dataset.width).toBe('measure');
	});

	it('caps a pane\'s cards at the reading measure only where the section asks', async () => {
		await page.viewport(1400, 900);
		const cards = createRawSnippet(() => ({ render: () => '<ul class="cards" style="display:block">Card</ul>' }));
		const { container } = await listSetup({
			sections: lineSections.map((section) =>
				section.heading === 'Visits' ? { ...section, content: cards, capsCards: true } : { ...section, content: cards }
			),
			sectionList: list({ picked: 'visits' })
		});
		await expect.element(page.getByText('Card').first()).toBeVisible();

		const capped = getComputedStyle(container.querySelector(':scope #visits .cards')!).maxInlineSize;
		const open = getComputedStyle(container.querySelector(':scope #contract .cards')!).maxInlineSize;
		expect(capped).not.toBe('none');
		expect(open).toBe('none');
	});

	it('leaves a dialog in a pane its own width, not the pane\'s reading measure (#3097)', async () => {
		await page.viewport(1400, 900);
		const content = createRawSnippet(() => ({ render: () => '<dialog>Wide</dialog>' }));
		const { container } = await listSetup({
			sections: lineSections.map((section) => (section.heading === 'Visits' ? { ...section, content } : section)),
			sectionList: list({ picked: 'visits' })
		});
		await expect.poll(() => container.querySelector(':scope #visits dialog')).not.toBeNull();

		expect(getComputedStyle(container.querySelector(':scope #visits dialog')!).maxInlineSize).toBe('none');
	});

	it('holds each line beside the pane to the row height', async () => {
		await page.viewport(1400, 900);
		const { container } = await listSetup();
		await expect.element(nav().getByRole('link', { name: 'Activity' })).toBeVisible();

		const line = container.querySelector(':scope nav .line') as HTMLElement;
		const probe = document.createElement('div');
		probe.style.blockSize = 'var(--row-height)';
		document.body.append(probe);
		onTestFinished(() => probe.remove());
		expect(line.getBoundingClientRect().height).toBeCloseTo(probe.getBoundingClientRect().height, 0);
	});

	it('grows a line beside the pane to hold a name that wraps', async () => {
		await page.viewport(1400, 900);
		const longName = 'Practice questions the Practice asks every Client';
		await listSetup({
			sections: lineSections.map((section) => (section.heading === 'Visits' ? { ...section, heading: longName } : section))
		});
		const link = nav().getByRole('link', { name: longName });
		await expect.element(link).toBeVisible();

		const line = link.element() as HTMLElement;
		expect(line.scrollHeight).toBeLessThanOrEqual(line.clientHeight);
		const next = nav().getByRole('link').nth(1).element();
		expect(next.getBoundingClientRect().top).toBeGreaterThanOrEqual(line.getBoundingClientRect().bottom - 1);
	});

	it('scrolls an opened heading that sits above the window into view', async () => {
		await page.viewport(1400, 300);
		const scrolled = await openContractScrolledPastHeader({
			sections: lineSections.map((section) => ({ ...section, content: tall }))
		});

		await expect
			.poll(() => scrolled.mock.contexts.map((element) => (element as HTMLElement).id))
			.toContain('contract-heading');
	});

	it('returns focus to the line that opened the section when the list comes back', async () => {
		await page.viewport(400, 900);
		const { rerender } = await listSetup({ sectionList: list({ picked: 'contract' }) });
		await expect.element(page.getByText('Draft contract')).toBeVisible();

		await rerender({ sectionList: list() });

		await expect.element(nav().getByRole('link', { name: 'Contract, Draft, not sent' })).toHaveFocus();
	});

	it('moves no focus when the address names no section', async () => {
		await page.viewport(1400, 900);
		const { rerender } = await listSetup();

		await rerender({ sectionList: list({ picked: 'nowhere' }) });

		await expect.element(nav().getByRole('link', { name: 'Activity' })).toBeVisible();
		await expect.poll(() => document.activeElement).toBe(document.body);
	});

	it('opens a closed section that find-in-page reveals', async () => {
		const onPick = vi.fn();
		const { container } = await listSetup({ sectionList: list({ onPick }) });

		container.querySelector(':scope #invoices')?.dispatchEvent(new Event('beforematch'));

		expect(onPick).toHaveBeenCalledExactlyOnceWith('invoices');
	});

	it('sets the address hash for a revealed section when no route owns it', async () => {
		const { container } = await listSetup();
		try {
			container.querySelector(':scope #invoices')?.dispatchEvent(new Event('beforematch'));

			expect(location.hash).toBe('#invoices');
		} finally {
			history.replaceState(history.state, '', location.pathname);
		}
	});

	it('holds the list while loading with bars, one line each', async () => {
		const { container } = await listSetup({
			read: { status: 'loading', label: 'Loading the care' },
			sectionList: list({ pendingLines: 5 })
		});

		expect(container.querySelectorAll(':scope nav li')).toHaveLength(5);
		expect(container.querySelectorAll(':scope nav a')).toHaveLength(0);
	});

	it('holds no line for a loading frame without a count', async () => {
		const { container } = await listSetup({ read: { status: 'loading', label: 'Loading the care' } });

		expect(container.querySelectorAll(':scope nav li')).toHaveLength(0);
	});

	it('draws nothing for a state still being read', async () => {
		const { container } = await listSetup({
			sections: [{ heading: 'Visits', content: textSnippet('Booked'), state: { pending: true } }]
		});

		expect(container.querySelector(':scope nav a[href="#visits"]')).not.toHaveAttribute('aria-label');
		expect(container.querySelectorAll(':scope nav a > *:not(.line-name)')).toHaveLength(0);
	});

	it('leaves a record without a sectionList as it was', async () => {
		const { container } = await setup();

		expect(container.querySelector(':scope .split')).toBeNull();
		expect(container.querySelector(':scope nav')).toBeNull();
		await expect.element(page.getByRole('heading', { level: 2, name: 'Visits' })).toBeVisible();
	});
});

const recordPage = (options: Partial<NonNullable<Properties['recordPage']>> = {}) => ({
	firstTab: 'Summary',
	tabs: [
		{ id: 'visits', label: 'Visits', value: 'None yet' },
		{ id: 'contract', label: 'Contract', value: 'Draft', tone: 'attention' as const }
	],
	backLabel: 'Ada Lovelace',
	pendingHome: ['Doulas', 'Activity'],
	...options
});
const tabNamed = (name: string) => page.getByRole('navigation', { name: 'Ada Lovelace' }).getByRole('link', { name, exact: true });
const rowNamed = (name: RegExp) => page.getByRole('listitem').getByRole('link', { name });

describe('RecordDetail.svelte recordPage (ADR-0089)', () => {
	const lead = createRawSnippet(() => ({ render: () => '<span>AL</span>' }));

	async function pageSetup(options: Partial<NonNullable<Properties['recordPage']>> = {}, overrides: SetupOptions = {}, width = 1600) {
		await page.viewport(width, 900);
		return setup({
			lead,
			sections: [
				{ heading: 'Visit requests', content: textSnippet('One asks for Friday'), isHome: true, place: 'first' },
				{ heading: 'Doulas', content: textSnippet('Priya Raman'), isHome: true, place: 'beside' },
				{ heading: 'Activity', content: textSnippet('Two entries'), isHome: true },
				{ heading: 'Visits', content: textSnippet('No Visits'), tab: 'visits' },
				{ heading: 'Hours', content: textSnippet('9 hours left'), tab: 'visits' },
				{ heading: 'Contract', content: textSnippet('Not sent'), tab: 'contract' },
				{ heading: 'Offers', content: textSnippet('None open') }
			],
			recordPage: recordPage(options),
			...overrides
		});
	}

	it('opens on the first tab, with a row for each of the others and what it says', async () => {
		const { container } = await pageSetup();

		expect(container.querySelector(':scope .lead')).not.toBeNull();
		await expect.element(tabNamed('Summary')).toHaveAttribute('aria-current', 'page');
		await expect.element(page.getByText('One asks for Friday')).toBeVisible();
		await expect.element(page.getByText('Priya Raman')).toBeVisible();
		await expect.element(page.getByText('Two entries')).toBeVisible();
		expect(container.querySelector(':scope .row-value[data-tone="attention"]')).toHaveTextContent('Draft');
		expect(container.querySelector(':scope #contract')).toHaveAttribute('hidden', 'until-found');
		expect(container.querySelector(':scope .split-back')).toBeNull();
	});

	it('shows every section of a tab, which says the lead one\'s heading, and puts the first tab away', async () => {
		const { container } = await pageSetup({ picked: 'visits' });

		await expect.element(tabNamed('Visits')).toHaveAttribute('aria-current', 'page');
		await expect.element(page.getByText('No Visits')).toBeVisible();
		await expect.element(page.getByText('9 hours left')).toBeVisible();
		expect(container.querySelector(':scope #activity')).toHaveAttribute('hidden', 'until-found');
		expect(container.querySelector(':scope .rp-top')).toHaveAttribute('hidden', 'until-found');
		expect(getComputedStyle(container.querySelector(':scope #visits-heading')!).clipPath).toBe('inset(50%)');
		expect(getComputedStyle(container.querySelector(':scope #hours-heading')!).clipPath).toBe('none');
	});

	it('names a tab\'s own sections as regions, and none it has put away', async () => {
		await pageSetup({ picked: 'visits' });

		await expect.element(page.getByRole('region', { name: 'Visits' })).toBeVisible();
		expect(page.getByRole('region').elements().map((region) => region.id)).toEqual(['visits', 'hours']);
	});

	it('opens the tab of a section that is not its first', async () => {
		await pageSetup({ picked: 'hours' });

		await expect.element(tabNamed('Visits')).toHaveAttribute('aria-current', 'page');
		await expect.element(page.getByText('No Visits')).toBeVisible();
	});

	it('leaves a page with no tab of its own under the first, with a way up to it', async () => {
		const onPick = vi.fn();
		await pageSetup({ picked: 'offers', onPick });

		await expect.element(tabNamed('Summary')).toHaveAttribute('aria-current', 'true');
		await expect.element(page.getByRole('heading', { level: 2, name: 'Offers' })).toBeVisible();
		await page.getByRole('link', { name: 'Summary', exact: true }).last().click();

		expect(onPick).toHaveBeenCalledExactlyOnceWith(undefined);
	});

	it('is one screen for each part where the tabs do not fit, under a link to the record', async () => {
		const { container } = await pageSetup({ picked: 'visits' }, {}, 320);

		expect(getComputedStyle(container.querySelector(':scope .rp-tabs')!).display).toBe('none');
		await expect.element(page.getByRole('heading', { level: 2, name: 'Visits' })).toBeVisible();
		await expect.element(page.getByRole('link', { name: 'Ada Lovelace' })).toBeVisible();
	});

	it('keeps the page when the address names a home section', async () => {
		const { container } = await pageSetup({ picked: 'activity' });

		expect(container.querySelector(':scope #activity')).not.toHaveAttribute('hidden');
		expect(container.querySelector(':scope .split-back')).toBeNull();
	});

	it('leaves the pane for the page through onPick', async () => {
		const onPick = vi.fn();
		await pageSetup({ picked: 'contract', onPick });

		await tabNamed('Summary').click();

		expect(onPick).toHaveBeenCalledExactlyOnceWith(undefined);
	});

	it('picks a row through onPick without the browser scrolling to its address', async () => {
		const onPick = vi.fn();
		await pageSetup({ onPick });

		await rowNamed(/^Contract/).last().click();

		expect(onPick).toHaveBeenCalledExactlyOnceWith('contract');
	});

	it('leaves a click beside the rows, and a modified click on one, to the browser', async () => {
		const onPick = vi.fn();
		const { container } = await pageSetup({ onPick });

		container.querySelector(':scope .rp-top')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		container
			.querySelector(':scope .rp-top a')!
			.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));

		expect(onPick).not.toHaveBeenCalled();
	});

	it('opens a section that find-in-page reveals', async () => {
		const onPick = vi.fn();
		const { container } = await pageSetup({ onPick });

		container.querySelector(':scope #contract')?.dispatchEvent(new Event('beforematch'));

		expect(onPick).toHaveBeenCalledExactlyOnceWith('contract');
	});

	it('sets the address hash when no route owns it', async () => {
		const { container } = await pageSetup();
		try {
			container.querySelector(':scope #contract')?.dispatchEvent(new Event('beforematch'));

			expect(location.hash).toBe('#contract');
		} finally {
			history.replaceState(history.state, '', location.pathname);
		}
	});

	it('moves focus to the heading of what is picked, and to its row when the page comes back', async () => {
		const screen = await pageSetup({}, {}, 320);
		await screen.rerender({ recordPage: recordPage({ picked: 'contract' }) });

		await expect.element(page.getByRole('heading', { level: 2, name: 'Contract' })).toHaveFocus();

		await screen.rerender({ recordPage: recordPage() });

		await expect.element(page.getByRole('link', { name: /^Contract/ })).toHaveFocus();
	});

	it('leaves focus on a tab that was pressed', async () => {
		const screen = await pageSetup();
		tabNamed('Contract').element().focus();
		await screen.rerender({ recordPage: recordPage({ picked: 'contract' }) });

		await expect.element(page.getByText('Not sent')).toBeVisible();
		await expect.element(tabNamed('Contract')).toHaveFocus();
	});

	it('draws a section\'s aside beside its heading', async () => {
		const aside = createRawSnippet(() => ({ render: () => '<a href="#all">All activity</a>' }));
		await pageSetup({}, { sections: [{ heading: 'Activity', content: textSnippet('Two entries'), isHome: true, aside }] });

		await expect.element(page.getByRole('link', { name: 'All activity' })).toBeVisible();
	});

	it('lets a home section run the width of the main column', async () => {
		const { container } = await pageSetup();

		const home = container.querySelector(':scope section#activity > stack-l')!;
		const child = home.lastElementChild!.getBoundingClientRect().width;
		expect(child).toBeCloseTo(home.getBoundingClientRect().width, 0);
	});

	it('holds the tabs and the home headings while loading, so nothing moves when they land', async () => {
		const { container } = await pageSetup({ backLabel: '' }, { read: { status: 'loading', label: 'Loading the record' }, title: '' });

		await expect.element(page.getByRole('navigation', { name: 'Summary' }).getByRole('link', { name: 'Contract' })).toBeVisible();
		expect(container.querySelector(':scope .lead-placeholder')).not.toBeNull();
		await expect.element(page.getByRole('heading', { level: 2, name: 'Doulas' })).toBeVisible();
		await expect.element(page.getByRole('status', { name: 'Loading the record' })).toBeVisible();
	});

	it("draws a route's own shape for the sections and the summary while loading, with a circle for its lead (#3615)", async () => {
		const { container } = await setup({
			title: '',
			read: { status: 'loading', label: 'Loading the Client' },
			lead: textSnippet('AL'),
			pendingSummary: textSnippet('Contact line'),
			pendingSections: textSnippet('Care cards')
		});

		await expect.element(page.getByRole('status', { name: 'Loading the Client' })).toHaveTextContent('Care cards');
		expect(container.querySelector(':scope .summary')!.textContent).toContain('Contact line');
		expect(container.querySelector(':scope .lead-placeholder')).not.toBeNull();
	});

	it("draws a section's aside right after its heading on an open record (#3615)", async () => {
		const aside = createRawSnippet(() => ({ render: () => '<a href="#all">All activity</a>' }));
		await setup({ sections: [{ heading: 'Activity', content: textSnippet('Three entries'), aside }] });

		const heading = page.getByRole('heading', { level: 2, name: 'Activity' }).element();
		const link = page.getByRole('link', { name: 'All activity' }).element();
		expect(heading.closest('.heading-with-act')).not.toBeNull();
		expect(link.closest('.heading-with-act')).toBe(heading.closest('.heading-with-act'));
	});
});
