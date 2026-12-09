<script lang="ts">
	/*
	 * PROTOTYPE -- throwaway, #3026. The real Engagement record
	 * (EngagementScreen on RecordDetail) under the real StaffTopBar, answered
	 * from fixtures, with the header facts switchable between variants.
	 *
	 * Run: `bun run dev` in app/, then open /prototype-engagement-record.
	 */
	import { onDestroy, type Component } from 'svelte';
	import { apiBaseURL } from '#lib/api.js';
	import { clearPageOverride, overridePage } from '#lib/appState.svelte.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import PageTitle from '#lib/components/PageTitle.svelte';
	import StaffTopBar from '#lib/components/organisms/StaffTopBar.svelte';
	import { proto, type HeaderVariant } from '#lib/prototype3026.svelte.js';
	import { toPageState } from '../routeFixture.js';
	import { respondWith } from '../style-guide/drag-surface/dragSurface.js';
	import { onCallFrom, scenarios, startedOn } from './fixtures.js';

	const variants: { key: HeaderVariant; name: string }[] = [
		{ key: 'A', name: 'As built: one muted run' },
		{ key: 'B', name: 'Ruled facts, label over value' },
		{ key: 'C', name: 'A sentence, said aloud' },
		{ key: 'D', name: 'Ruled facts with the care line' }
	];

	proto.isActive = true;
	proto.onCallFrom = onCallFrom;
	proto.startedOn = startedOn;
	onDestroy(() => (proto.isActive = false));

	let scenarioKey = $state('owner');
	let width = $state<'full' | '375'>('full');
	let theme = $state<'system' | 'light' | 'dark'>('system');
	let isBarOpen = $state(false);

	const scenario = $derived(scenarios.find((each) => each.key === scenarioKey) ?? scenarios[0]!);
	// Round 2: the arrows walk the section list; the header is a select.
	const lists = [
		{ key: 'states', name: 'L1 As built: a state on every line' },
		{ key: 'trimmed', name: 'L2 Trimmed: a state on the five at-a-glance lines' },
		{ key: 'flags', name: 'L3 Flags only: names, and a badge where someone must act' }
	] as const;
	// Round 3: the arrows walk how a flagged line asks for attention.
	const flags = [
		{ key: 'badge', name: 'F0 As chosen: the badge, today\'s words' },
		{ key: 'short', name: 'F1 Badge, the roster\'s and the glossary\'s words' },
		{ key: 'line', name: 'F2 A sentence under the name' },
		{ key: 'summary', name: 'F3 Sentences above the list, a mark on the line' },
		{ key: 'mark', name: 'F4 A mark alone' }
	] as const;
	// Round 4 (#3028): the arrows walk the On call pane.
	const panes = [
		{ key: 'plain', name: 'Q1 Tonight, and who can cover' },
		{ key: 'nights', name: 'Q2 Tonight, then the next 14 nights' },
		{ key: 'calendar', name: 'Q3 Tonight, then a calendar of the on-call days' },
		{ key: 'built', name: 'P0 As built' }
	] as const;
	// Round 5 (#3029): the arrows walk the Birth Plan pane.
	const plans = [
		{ key: 'whole', name: 'B1 The whole plan, with links to its parts' },
		{ key: 'parts', name: 'B2 The plan folded into its parts' },
		{ key: 'built', name: 'B0 As built: capped, the rest on its own page' }
	] as const;
	// Round 6 (#3030): the arrows walk the Visits pane.
	const visitPanes = [
		{ key: 'log', name: 'V1 A log: each Visit, its facts over its note' },
		{ key: 'rail', name: 'V2 A log with the day in a column beside the note' },
		{ key: 'built', name: 'V0 As built: a table, notes in a column' }
	] as const;
	// Round 7 (#3030): the arrows walk how a change opens.
	const edits = [
		{ key: 'place', name: 'E1 The form takes the entry\'s place' },
		{ key: 'dialog', name: 'E2 The form in a dialog' },
		{ key: 'under', name: 'E0 As built: the form under the entry' }
	] as const;
	// Round 8 (#3031): the arrows walk the Messages pane.
	const threads = [
		{ key: 'chatquiet', name: 'M5 The page scrolls, the reply row stays' },
		{ key: 'ledger', name: 'M1 Ruled by day' },
		{ key: 'built', name: 'M0 As built' }
	] as const;
	// Round 9 (#3032): the arrows walk the Care Plan pane.
	const cares = [
		{ key: 'brief', name: 'C3 A briefing, each answer changed on its own' },
		{ key: 'whole', name: 'C1 Laid open under its part names' },
		{ key: 'parts', name: 'C2 Folded into parts, as the Birth Plan' },
		{ key: 'built', name: 'C0 As built' }
	] as const;
	// Round 10 (#3033): the arrows walk the Contract pane.
	const contracts = [
		{ key: 'stack', name: 'K3 Steps stacked, the fee with them' },
		{ key: 'steps', name: 'K2 Three steps' },
		{ key: 'facts', name: 'K1 Facts' },
		{ key: 'built', name: 'K0 As built' }
	] as const;
	// Round 11 (#3034): the arrows walk the Invoices pane.
	const invoiceLooks = [
		{ key: 'icons', name: 'I8 Create Invoice beside what is not billed' },
		{ key: 'open', name: 'I2 A table, the rest of a row opens under it' },
		{ key: 'slim', name: 'I1 A table, every act in the row' },
		{ key: 'built', name: 'I0 As built' }
	] as const;
	// Round 12 (#3035): the arrows walk the Offers pane.
	const offerLooks = [
		{ key: 'wide', name: 'O7 Wide card: who, when, fee' },
		{ key: 'band', name: 'O8 The answer as the card\'s header' },
		{ key: 'lead', name: 'O9 Name and fee lead' },
		{ key: 'cards', name: 'O6 A card per Offer' },
		{ key: 'strip', name: 'O5 Each Offer its facts in a row' },
		{ key: 'groups', name: 'O4 Grouped by answer' },
		{ key: 'story', name: 'O3 The open Offer, then what came before' },
		{ key: 'list', name: 'O2 Each Offer an entry' },
		{ key: 'rows', name: 'O1 A table whose rows open' },
		{ key: 'built', name: 'O0 As built' }
	] as const;
	const outcomeLooks = [
		{ key: 'dialog', name: 'B1 A statement, the question in a dialog' },
		{ key: 'ask', name: 'B2 The question on the pane until answered' },
		{ key: 'built', name: 'B0 As built' }
	] as const;
	const feeLooks = [
		{ key: 'band', name: 'F1 A card per fee, paid or not as its header' },
		{ key: 'built', name: 'F0 As built' }
	] as const;
	const activityLooks = [
		{ key: 'days', name: 'A1 A log by day, an icon per kind' },
		{ key: 'lines', name: 'A2 One line per event, the day at its start' },
		{ key: 'built', name: 'A0 As built' }
	] as const;
	const detailLooks = [
		{ key: 'header', name: 'D5 Change a fact where the header shows it' },
		{ key: 'acts', name: 'D6 People, then the care and its acts' },
		{ key: 'tiles', name: 'D3 Fact tiles, the Client as a card' },
		{ key: 'profile', name: 'D4 The Client beside the work' },
		{ key: 'rows', name: 'D1 Every fact a row, Change beside it' },
		{ key: 'groups', name: 'D2 Grouped: the Client, this work, change' },
		{ key: 'built', name: 'D0 As built' }
	] as const;
	const current = $derived(detailLooks.find((each) => each.key === proto.details) ?? detailLooks[0]);

	const stay = (name: string) => `#/prototype-engagement-record?nav=${encodeURIComponent(name)}`;

	function cycle(step: number) {
		const index = detailLooks.findIndex((each) => each.key === proto.details);
		proto.details = detailLooks[(index + step + detailLooks.length) % detailLooks.length]!.key;
	}

	function onKeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement | null;
		if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
		if (target?.isContentEditable) return;
		if (event.key === 'ArrowLeft') cycle(-1);
		if (event.key === 'ArrowRight') cycle(1);
	}

	// The artifact routes on the hash, so a section's own `#id` link is kept
	// off the router and opens its section through the switcher's state.
	function onClick(event: MouseEvent) {
		const anchor = (event.target as HTMLElement | null)?.closest('a');
		const href = anchor?.getAttribute('href');
		if (!href?.startsWith('#') || href.startsWith('#/')) return;
		event.preventDefault();
		if (href !== '#main') proto.section = href.slice(1) || undefined;
	}

	$effect.pre(() => {
		const fixture = scenario.fixture;
		proto.section = 'details';
		proto.onCallFrom = scenario.onCallFrom;
		overridePage(toPageState(fixture));
		const realFetch = fetch;
		// eslint-disable-next-line unicorn/no-global-object-property-assignment
		globalThis.fetch = respondWith(fixture.respond, apiBaseURL(), fixture.name);
		return () => {
			// eslint-disable-next-line unicorn/no-global-object-property-assignment
			globalThis.fetch = realFetch;
			clearPageOverride();
		};
	});

	$effect(() => {
		if (theme === 'system') delete document.documentElement.dataset.theme;
		else document.documentElement.dataset.theme = theme;
	});

	const signOut = async () => ({ ok: true }) as const;
	const navItems = ['Overview', 'Clients', 'Schedule', 'On call', 'Invoices', 'Contracts', 'Offers', 'Settings'].map((label) => ({
		label,
		href: stay(label),
		current: label === 'Clients'
	}));
	const isDoula = $derived(scenario.key === 'doula');
</script>

<svelte:window onkeydown={onKeydown} />
<PageTitle page="PROTOTYPE #3026 Engagement record" />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="frame" data-width={width} onclick={onClick}>
	<Link href="#main" label="Skip to main content" variant="skip" />
	<StaffTopBar
		{navItems}
		practices={[{ practiceId: 'practice-1', practiceName: 'Rooted Birth Collective', roles: ['owner'], employmentType: 'employee', href: stay('practice') }]}
		currentPracticeId="practice-1"
		firstName={isDoula ? 'Priya' : 'Renata'}
		lastName={isDoula ? 'Raman' : 'Alvarez'}
		email="staff@example.test"
		accountHref={stay('account')}
		{signOut}
	/>
	<main id="main" tabindex="-1">
		{#key scenario.key}
			{@const Screen = scenario.fixture.component as Component}
			<Screen {...scenario.fixture.props ?? {}} />
		{/key}
	</main>
</div>

<div class="switcher">
	<button type="button" onclick={() => cycle(-1)} aria-label="Previous variant">←</button>
	<span class="label">{current.name}</span>
	<button type="button" onclick={() => cycle(1)} aria-label="Next variant">→</button>
	<button type="button" onclick={() => (isBarOpen = !isBarOpen)}>{isBarOpen ? 'Fewer' : 'More'}</button>
	{#if isBarOpen}
	<label>
		<span>Visits</span>
		<select bind:value={proto.visits}>
			{#each visitPanes as option (option.key)}
				<option value={option.key}>{option.name}</option>
			{/each}
		</select>
	</label>
	<label>
		<span>Birth Plan</span>
		<select bind:value={proto.plan}>
			{#each plans as option (option.key)}
				<option value={option.key}>{option.name}</option>
			{/each}
		</select>
	</label>
	<label>
		<span>On call</span>
		<select bind:value={proto.pane}>
			{#each panes as option (option.key)}
				<option value={option.key}>{option.name}</option>
			{/each}
		</select>
	</label>
	<label>
		<span>Flag</span>
		<select bind:value={proto.flag}>
			{#each flags as option (option.key)}
				<option value={option.key}>{option.name}</option>
			{/each}
		</select>
	</label>
	<label>
		<span>List</span>
		<select bind:value={proto.list}>
			{#each lists as option (option.key)}
				<option value={option.key}>{option.name}</option>
			{/each}
		</select>
	</label>
	<label>
		<span>Header</span>
		<select bind:value={proto.header}>
			{#each variants as option (option.key)}
				<option value={option.key}>{option.key}: {option.name}</option>
			{/each}
		</select>
	</label>
	<label>
		<span>Record</span>
		<select bind:value={scenarioKey}>
			{#each scenarios as option (option.key)}
				<option value={option.key}>{option.name}</option>
			{/each}
		</select>
	</label>
	<label>
		<span>Width</span>
		<select bind:value={width}>
			<option value="full">This window</option>
			<option value="375">Phone, 375</option>
		</select>
	</label>
	<label>
		<span>Theme</span>
		<select bind:value={theme}>
			<option value="system">System</option>
			<option value="light">Light</option>
			<option value="dark">Dark</option>
		</select>
	</label>
	<label><input type="checkbox" bind:checked={proto.hasPhone} /> <span>Phone in header</span></label>
	<label><input type="checkbox" bind:checked={proto.hasBack} /> <span>Back link</span></label>
	{/if}
</div>

<style>
	:global(:root) {
		--thread-dock-offset: 6.5rem;
	}

	.frame {
		container-type: inline-size;
		margin-inline: auto;
		inline-size: 100%;
		min-block-size: 100vh;
		padding-block-end: var(--space-12);
		background-color: var(--color-surface);
	}

	.frame[data-width='375'] {
		inline-size: 375px;
		outline: var(--border-thin) solid var(--color-outline);
	}

	.frame > :global(main) {
		font-size: var(--text-body-size);
	}

	.switcher {
		position: fixed;
		inset-block-end: var(--space-3);
		inset-inline: var(--space-2);
		z-index: 20;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--space-1) var(--space-3);
		margin-inline: auto;
		inline-size: fit-content;
		max-inline-size: 100%;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius);
		background: var(--color-on-surface);
		color: var(--color-surface);
		font-size: var(--text-meta-size);
	}

	.switcher button {
		border: 0;
		padding: var(--space-1) var(--space-2);
		background: none;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}

	.switcher select {
		font: inherit;
	}

	label {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}
</style>
