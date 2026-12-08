<script lang="ts">
	/*
	 * PROTOTYPE (#3028), round 2. The pane answers one question first, "who
	 * has tonight", and when the answer is nobody the acts that fix it are
	 * Buttons under the answer. `nights` and `calendar` add the coming
	 * nights, each one saying who has it.
	 */
	import type { Snippet } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import type { CoverageGap, DayRange } from '#lib/onCall.js';

	interface Row {
		staffId: string;
		label: string;
		from?: string;
		to?: string;
		value: string;
		changes?: string;
		isDetailShown?: boolean;
	}

	interface Props {
		variant: 'plain' | 'nights' | 'calendar';
		tonight?: { text: string; isNobody: boolean };
		window: DayRange;
		rows: Row[];
		gaps: CoverageGap[];
		today: string;
		sayDay: (day: string) => string;
		onChange: (staffId: string) => void;
		form: Snippet<[Row]>;
		/** The uncovered gap behind "nobody tonight", when the reader may name its cover. */
		openGap?: CoverageGap;
		onCover: (gap: CoverageGap, staffId: string, name: string) => void;
		onRecordGap?: () => void;
		onPutOn?: () => void;
		isToldLineShown: boolean;
		gapForm?: Snippet;
	}

	let { variant, tonight, window, rows, gaps, today, sayDay, onChange, form, openGap, onCover, onRecordGap, onPutOn, isToldLineShown, gapForm }: Props = $props();

	// Not served yet: what else each Doula holds tonight (the roster read knows it).
	const ELSEWHERE: Record<string, string> = {
		'Marisol Terrazas': 'On call for 2 other births tonight'
	};

	const DAY_MS = 86_400_000;
	const dayAt = (day: string, offset: number) => new Date(Date.parse(`${day}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10);
	const first = (name: string) => name.split(' ')[0]!;

	const candidates = $derived(openGap ? rows.filter((row) => row.staffId !== openGap.staffId) : []);

	interface Night {
		day: string;
		holders: string[];
		isIn: boolean;
	}

	// Who has a night: on call that day, and not out from that evening to the next morning unless covered.
	function nightOf(day: string): Night {
		const from = Date.parse(`${day}T23:00:00Z`);
		const to = from + 10 * 3_600_000;
		const holders: string[] = [];
		for (const row of rows) {
			if (!row.from || !row.to || day < row.from || day > row.to) continue;
			const out = gaps.find((gap) => gap.staffId === row.staffId && Date.parse(gap.startsAt) < to && Date.parse(gap.endsAt) > from);
			if (!out) holders.push(first(row.label));
			else if (out.coveringStaffName) holders.push(first(out.coveringStaffName));
		}
		return { day, holders: [...new Set(holders)], isIn: day >= window.start && day <= window.end };
	}

	const strip = $derived(
		Array.from({ length: 14 }, (_, index) => nightOf(dayAt(today < window.start ? window.start : today, index))).filter((night) => night.isIn)
	);

	const weeks = $derived.by(() => {
		const startDow = (new Date(`${window.start}T00:00:00Z`).getUTCDay() + 6) % 7;
		const firstDay = dayAt(window.start, -startDow);
		const count = Math.round((Date.parse(window.end) - Date.parse(firstDay)) / DAY_MS) + 1;
		return Array.from({ length: Math.ceil(count / 7) * 7 }, (_, index) => nightOf(dayAt(firstDay, index)));
	});

	const format = (day: string, options: Intl.DateTimeFormatOptions) =>
		new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
	const dayOfMonth = (day: string) =>
		day.endsWith('-01') || day === window.start ? format(day, { month: 'short', day: 'numeric' }) : String(Number(day.slice(8)));
</script>

{#snippet cell(night: Night, label: string)}
	<span class="date">{label}</span>
	{#if !night.isIn}
		<span class="visually-hidden">Not on call</span>
	{:else if night.holders.length === 0}
		<span class="hole"><Icon name="warning" size={16} /> Nobody</span>
	{:else}
		<span class="holder">{night.holders.join(', ')}</span>
	{/if}
{/snippet}

{#if tonight}
	<div class="tonight column">
		<p class="answer">
			{#if tonight.isNobody}<Icon name="warning" size={24} />{/if}
			<span>{tonight.text}</span>
		</p>
		{#if tonight.isNobody}
			{#if candidates.length > 0 && openGap}
				<ul class="candidates">
					{#each candidates as row (row.staffId)}
						<li>
							<span class="who">
								<span class="name">{row.label}</span>
								<span class="quiet">{ELSEWHERE[row.label] ?? 'On call for no other birth tonight'}</span>
							</span>
							<Button label="{first(row.label)} covers tonight" onClick={() => onCover(openGap, row.staffId, row.label)} />
						</li>
					{/each}
				</ul>
			{/if}
			{#if isToldLineShown}
				<p class="quiet">Every Owner and Admin has been told.</p>
			{/if}
		{/if}
		{#if (tonight.isNobody && onPutOn) || onRecordGap}
			<div class="acts">
				{#if tonight.isNobody && onPutOn}
					<Button label="Put another Doula on this birth" variant="secondary" onClick={onPutOn} />
				{/if}
				{#if onRecordGap}
					<Button label="Record a time a Doula cannot be reached" variant="secondary" onClick={onRecordGap} />
				{/if}
			</div>
		{/if}
		{#if gapForm}{@render gapForm()}{/if}
	</div>
{/if}

{#if variant === 'nights' && strip.length > 0}
	<div class="column">
		<h3>The next {strip.length} nights</h3>
		<ol class="strip">
			{#each strip as night (night.day)}
				<li data-today={night.day === today ? '' : undefined}>
					{@render cell(night, night.day === today ? 'Tonight' : format(night.day, { weekday: 'short', day: 'numeric' }))}
				</li>
			{/each}
		</ol>
	</div>
{:else if variant === 'calendar'}
	<div class="column">
		<h3>The on-call days, <time datetime={window.start}>{sayDay(window.start)}</time> to <time datetime={window.end}>{sayDay(window.end)}</time></h3>
		<ol class="calendar">
			{#each ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as name (name)}
				<li class="dow" aria-hidden="true">{name}</li>
			{/each}
			{#each weeks as night (night.day)}
				<li data-out={night.isIn ? undefined : ''} data-today={night.day === today ? '' : undefined}>
					{@render cell(night, night.day === today ? 'Today' : dayOfMonth(night.day))}
				</li>
			{/each}
		</ol>
	</div>
{/if}

<div class="column">
	<h3>Doulas on this birth</h3>
	<ul class="doulas">
		{#each rows as row (row.staffId)}
			<li>
				<span class="who">
					<span class="name">{row.label}</span>
					<span class="quiet">
						{#if row.from && row.to}
							On call <time datetime={row.from}>{sayDay(row.from)}</time> to <time datetime={row.to}>{sayDay(row.to)}</time>
						{:else}
							{row.value}
						{/if}
					</span>
				</span>
				{#if row.changes}
					<Button label="Change days" variant="secondary" expanded={row.isDetailShown} onClick={() => onChange(row.staffId)} />
				{/if}
				{#if row.isDetailShown}
					<div class="row-form">{@render form(row)}</div>
				{/if}
			</li>
		{/each}
	</ul>
</div>

<style>
	h3 {
		margin: 0 0 var(--space-2);
		font-size: var(--text-body-size);
		font-weight: 600;
	}

	.tonight {
		display: grid;
		gap: var(--space-3);
		padding-block: var(--space-4);
		border-block: var(--border-thin) solid var(--color-outline-variant);
	}

	.answer {
		display: flex;
		gap: var(--space-2);
		align-items: flex-start;
		margin: 0;
		font-size: var(--text-subheading-size);
		font-weight: 600;
		line-height: 1.3;
	}

	.answer :global(svg),
	.hole {
		color: var(--color-warning);
	}

	.answer :global(svg) {
		flex: none;
	}

	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}

	.quiet {
		margin: 0;
		color: var(--color-on-surface-variant);
		font-variant-numeric: tabular-nums;
	}

	.candidates,
	.doulas,
	.strip,
	.calendar {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.candidates li,
	.doulas li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		align-items: center;
		padding-block: var(--space-2);
	}

	.doulas li {
		justify-content: space-between;
		padding-block: var(--space-3);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.who {
		display: grid;
		gap: var(--space-1);
		min-inline-size: min(100%, 18rem);
	}

	.name,
	.holder,
	.hole {
		font-weight: 600;
	}

	.row-form {
		flex-basis: 100%;
	}

	.strip,
	.calendar {
		display: grid;
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
		border-inline-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.strip {
		grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr));
	}

	.calendar {
		grid-template-columns: repeat(7, minmax(0, 1fr));
	}

	.strip li,
	.calendar li {
		display: grid;
		gap: var(--space-1);
		align-content: start;
		min-block-size: 4.5rem;
		padding: var(--space-2);
		border-block-end: var(--border-thin) solid var(--color-outline-variant);
		border-inline-end: var(--border-thin) solid var(--color-outline-variant);
		overflow-wrap: anywhere;
	}

	.calendar .dow {
		min-block-size: 0;
		color: var(--color-on-surface-muted);
	}

	.date {
		color: var(--color-on-surface-muted);
		font-variant-numeric: tabular-nums;
	}

	.hole {
		display: inline-flex;
		gap: var(--space-1);
		align-items: center;
	}

	[data-today] {
		background-color: var(--color-surface-container);
	}

	[data-today] .date {
		color: var(--color-on-surface);
		font-weight: 600;
	}

	[data-out] > * {
		visibility: hidden;
	}
</style>
