<script lang="ts">
	/*
	 * The month beside or above the list (ADR-0077, #3510, #3631). A real
	 * table: a column heading for each weekday, a cell for each day. Where
	 * this calendar is wide enough a day holds up to two Visits by the
	 * Client's first name, in the hue of the person who holds it, and "n
	 * more" past that; where it is not, a day shows a dot for each Visit (a
	 * number past three). Which of the two is a query on this component's
	 * own width, never the device.
	 *
	 * Every day of the month is a button that starts a Visit on it, except a
	 * day of dots, which moves the list to its Visits. The days are one tab
	 * stop, moved through with the arrow keys, as a date grid is.
	 *
	 * A day keeps its shape: square while it shows dots, and while it shows
	 * names as tall as two names and "n more" need. The calendar takes the
	 * height its weeks need and never stretches them to fill the panel.
	 */
	import { tick } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import { hueOfPerson } from '#lib/personHue.js';
	import { addDays } from '#lib/dayRange.js';
	import { dayWords, monthOfDay, monthTitle, monthWeeks, WEEKDAYS } from '#lib/scheduleMonth.js';
	import { scheduledVisitParts } from '#lib/dates.js';
	import type { ScheduledVisit } from '#lib/visitSchedule.js';

	interface Properties {
		month: string;
		today: string;
		timeZone: string;
		now: Date;
		byDay: ReadonlyMap<string, readonly ScheduledVisit[]>;
		hasManyDoulas: boolean;
		isBusy?: boolean;
		isCurrentMonth: boolean;
		onPage: (direction: -1 | 1) => void;
		onToday: () => void;
		onOpen: (visit: ScheduledVisit) => void;
		onShowDay: (day: string) => void;
		/**
		Starts a Visit on a day; absent for a reader who cannot add one.
		*/
		onAddOn?: (day: string) => void;
	}

	let { month, today, timeZone, now, byDay, hasManyDoulas, isBusy = false, isCurrentMonth, onPage, onToday, onOpen, onShowDay, onAddOn }: Properties = $props();

	const MOST_NAMES = 2;
	const MOST_DOTS = 3;
	const weeks = $derived(monthWeeks(month));
	const personOf = (visit: ScheduledVisit) => (hasManyDoulas ? visit.staffId : visit.engagementId);
	const firstName = (visit: ScheduledVisit) => visit.clientName.trim().split(/\s+/, 1)[0]!;
	const visitName = (visit: ScheduledVisit, day: string) =>
		`${visit.clientName}, ${dayWords(day)}, ${scheduledVisitParts(visit.scheduledAt, timeZone, now).clock}`;
	const dayLabel = (day: string, count: number) => `${dayWords(day)}, ${count} ${count === 1 ? 'Visit' : 'Visits'}`;
	const namesOf = (held: readonly ScheduledVisit[]) => (held.length > MOST_NAMES ? held.slice(0, MOST_NAMES - 1) : held);

	let focusedDay = $state<string>();
	const restingDay = $derived(monthOfDay(today) === month ? today : `${month}-01`);
	const tabDay = $derived(focusedDay !== undefined && monthOfDay(focusedDay) === month ? focusedDay : restingDay);

	const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

	let table = $state<HTMLTableElement>();

	function dayButton(day: string): HTMLButtonElement | undefined {
		const buttons = table?.querySelectorAll<HTMLButtonElement>(`td[data-day="${CSS.escape(day)}"] > button.day`) ?? [];
		return [...buttons].find((button) => button.checkVisibility());
	}

	async function moveFocus(event: KeyboardEvent) {
		const step = STEPS[event.key];
		const from = (event.target as HTMLElement).closest('td')?.dataset.day;
		if (step === undefined || from === undefined || !(event.target as HTMLElement).classList.contains('day')) return;
		const to = addDays(from, step);
		if (monthOfDay(to) !== month) return;
		event.preventDefault();
		focusedDay = to;
		await tick();
		dayButton(to)?.focus();
	}
</script>

<section class="calendar" aria-labelledby="calendar-title" aria-busy={isBusy}> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<div class="bar">
		<Heading level={2} variant="section" id="calendar-title" text={monthTitle(month)} />
		<div class="moves">
			{#if !isCurrentMonth}
				<Button label="Today" variant="secondary" size="sm" onClick={onToday} />
			{/if}
			<Button label="Earlier month" variant="secondary" icon="caret-left" iconOnly onClick={() => onPage(-1)} />
			<Button label="Later month" variant="secondary" icon="caret-right" iconOnly onClick={() => onPage(1)} />
		</div>
	</div>
	<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a month grid of days, not a list of records: DataTable has no cell that is a day -->
	<table bind:this={table}>
		<thead>
			<tr>
				{#each WEEKDAYS as weekday (weekday.full)}
					<th scope="col"><abbr title={weekday.full}>{weekday.short}</abbr></th>
				{/each}
			</tr>
		</thead>
		<tbody>
			{#each weeks as week (week[0]!.day)}
				<tr>
					{#each week as { day, isInMonth } (day)}
						{@const held = isInMonth ? (byDay.get(day) ?? []) : []}
						{@const stop = !onAddOn || day === tabDay ? 0 : -1}
						<td data-day={isInMonth ? day : undefined} class:out={!isInMonth} class:past={day < today} class:now={day === today} class:held={held.length > 0}>
							{#if isInMonth && onAddOn}
								<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the day itself, a button the size of its cell under the names it holds; Button has no cell-sized shape (#3631) -->
								<button type="button" class="day add" tabindex={stop} aria-label={`Add a Visit, ${dayWords(day)}`} onclick={() => onAddOn(day)} onkeydown={moveFocus} onfocus={() => (focusedDay = day)}>
									<span class="plus" aria-hidden="true"><Icon name="plus" size={16} /></span>
								</button>
							{/if}
							{#if held.length > 0}
								<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a day of dots is one button that covers its cell and moves the list to it (#3510) -->
								<button type="button" class="day show" tabindex={stop} aria-label={dayLabel(day, held.length)} onclick={() => onShowDay(day)} onkeydown={moveFocus} onfocus={() => (focusedDay = day)}></button>
							{/if}
							<time datetime={day} aria-current={day === today ? 'date' : undefined}>{Number(day.slice(8))}</time>
							{#each namesOf(held) as visit (visit.visitId)}
								<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a day cell holds a person's name set in her hue; Button has no per-person color or cell-sized shape (#3510) -->
								<button type="button" class="name {hueOfPerson(personOf(visit))}" aria-label={visitName(visit, day)} onclick={() => onOpen(visit)}>
									{firstName(visit)}
								</button>
							{/each}
							{#if held.length > MOST_NAMES}
								<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the "n more" text link inside a day cell; Button has no cell-sized shape (#3510) -->
								<button type="button" class="more" onclick={() => onShowDay(day)}>{held.length - namesOf(held).length} more</button>
							{/if}
							{#if held.length > 0}
								<span class="dots" aria-hidden="true">
									{#if held.length > MOST_DOTS}
										<b>{held.length}</b>
									{:else}
										{#each held as visit (visit.visitId)}<i class={hueOfPerson(personOf(visit))}></i>{/each}
									{/if}
								</span>
							{/if}
						</td>
					{/each}
				</tr>
			{/each}
		</tbody>
	</table>
</section>

<style>
	@layer components {
		.calendar {
			container: calendar / inline-size;
			display: flex;
			flex-direction: column;
			gap: var(--space-4);
		}

		.calendar > * {
			font-size: var(--text-body-size);
		}

		.bar {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-3);
			padding-inline: var(--panel-bleed, 0);
		}

		.moves {
			display: flex;
			align-items: center;
			gap: var(--space-2);
		}

		/* Seven columns that never go under a 44px target: the gap is half
		   the smallest step, so 320px of calendar still holds them. */
		table {
			--day-gap: calc(var(--space-1) / 2);

			display: grid;
			inline-size: 100%;
			border-collapse: separate;
		}

		thead,
		tbody {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--day-gap);
		}

		tr {
			display: grid;
			grid-template-columns: repeat(7, minmax(0, 1fr));
			gap: var(--day-gap);
		}

		th {
			padding-block-end: var(--space-2);
			color: var(--color-on-surface-muted);
			font-weight: var(--font-weight-normal);
			text-align: center;
		}

		abbr {
			text-decoration: none;
		}

		td {
			position: relative;
			display: flex;
			flex-direction: column;
			align-items: center;
			gap: var(--space-1);
			min-inline-size: 0;
			aspect-ratio: 1;
			padding: var(--space-1) 0;
			border-radius: var(--radius-chart);
			background-color: var(--color-surface-container);
		}

		td.out {
			background: none;
		}

		td.out time,
		td.past time {
			color: var(--color-on-surface-muted);
		}

		time {
			position: relative;
			display: grid;
			place-items: center;
			flex: none;
			min-inline-size: var(--space-6);
			block-size: var(--space-6);
			border-radius: var(--radius-pill);
			font-variant-numeric: tabular-nums;
			pointer-events: none;
		}

		.now time {
			background-color: var(--color-primary);
			color: var(--color-on-primary);
			font-weight: var(--font-weight-semibold);
		}

		.name,
		.more,
		.day {
			font: inherit;
		}

		.day {
			position: absolute;
			inset: 0;
			padding: 0;
			border: 0;
			border-radius: inherit;
			background: none;
			color: var(--color-on-surface-variant);
			cursor: pointer;
		}

		.day:hover {
			background-color: var(--color-surface-container-high);
		}

		/* A day of dots moves the list to its Visits; a day with none starts one. */
		.held .add,
		.plus {
			display: none;
		}

		.name {
			position: relative;
			display: none;
			min-inline-size: 0;
			min-block-size: var(--target-min-aa);
			padding: 0 var(--space-1);
			border: 0;
			border-radius: var(--space-2);
			background-color: var(--chip-bg);
			color: var(--chip-fg);
			line-height: var(--text-label-leading);
			text-align: start;
			overflow-wrap: anywhere;
			cursor: pointer;
		}

		.more {
			position: relative;
			display: none;
			min-block-size: var(--target-min-aa);
			padding: 0 var(--space-1);
			border: 0;
			background: none;
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-semibold);
			text-align: start;
			white-space: nowrap;
			cursor: pointer;
		}

		.more:hover {
			text-decoration: underline;
		}

		.dots {
			position: relative;
			display: flex;
			align-items: center;
			justify-content: center;
			gap: var(--space-1);
			min-block-size: var(--space-2);
			pointer-events: none;
		}

		i {
			inline-size: var(--space-2);
			block-size: var(--space-2);
			border-radius: 50%;
			background-color: var(--chip-fg);
		}

		b {
			min-inline-size: var(--space-5);
			border-radius: var(--radius-pill);
			background-color: var(--color-primary-container);
			color: var(--color-on-primary-container);
			font-weight: var(--font-weight-semibold);
			line-height: var(--text-label-leading);
			text-align: center;
		}

		.teal {
			--chip-bg: var(--color-person-teal);
			--chip-fg: var(--color-on-person-teal);
		}

		.blue {
			--chip-bg: var(--color-person-blue);
			--chip-fg: var(--color-on-person-blue);
		}

		.green {
			--chip-bg: var(--color-person-green);
			--chip-fg: var(--color-on-person-green);
		}

		.violet {
			--chip-bg: var(--color-person-violet);
			--chip-fg: var(--color-on-person-violet);
		}

		.olive {
			--chip-bg: var(--color-person-olive);
			--chip-fg: var(--color-on-person-olive);
		}

		/* Where the panel runs to the page's edges, the days take the gutter
		   back once they keep 44px inside it: seven days, their gaps and two
		   gutters. */
		@container calendar (min-width: 24rem) {
			table {
				padding-inline: var(--panel-bleed, 0);
			}
		}

		/* Unavoidable (ADR-0024): a name is one of two presentations of a day's
		   Visits, and nothing intrinsic picks between "a name" and "a dot".
		   44rem is a decided floor: seven days of 93px to 100px (93px where the
		   page gutters are taken back), each holding a chip whose first name of
		   eight letters at 16px sits on one line; a longer name wraps inside its
		   chip rather than being cut. */
		@container calendar (min-width: 44rem) {
			table {
				--day-gap: var(--space-1);
			}

			td {
				align-items: stretch;
				aspect-ratio: auto;
				min-block-size: calc(var(--space-6) + 3 * var(--target-min-aa) + 4 * var(--space-1));
				padding: var(--space-1);
			}

			time {
				align-self: start;
			}

			.name,
			.more {
				display: block;
			}

			.dots,
			.show {
				display: none;
			}

			.held .add,
			.plus {
				display: flex;
			}

			.plus {
				position: absolute;
				inset-block-start: var(--space-1);
				inset-inline-end: var(--space-1);
				place-items: center;
				inline-size: var(--space-6);
				block-size: var(--space-6);
				opacity: 0;
			}

			.add:is(:hover, :focus-visible) .plus {
				opacity: 1;
			}
		}
	}
</style>
