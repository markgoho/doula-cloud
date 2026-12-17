<script lang="ts">
	/*
	 * The month as one calendar (ADR-0077, #3510, #3631, #3682). A real
	 * table: a column heading for each weekday, a cell for each day. Where
	 * this calendar is wide enough a day holds up to three Visits as a time
	 * and the Client's first name, in the hue of the person who holds it, or
	 * two and "N more" past that, which opens the week; where it is not, a day
	 * shows a dot for each Visit (a number past three). Which of the two is a
	 * query on this component's own width, never the device.
	 *
	 * A day is a press target of its own, under the Visits it holds: wide it
	 * adds a Visit on the day, narrow it picks the day, whose Visits the
	 * screen draws under the calendar. The days are one tab stop, moved
	 * through with the arrow keys, as a date grid is.
	 *
	 * A day keeps its shape: square while it shows dots, and while it shows
	 * names as tall as three names need. The calendar takes the height its
	 * weeks need and never stretches them to fill the panel.
	 */
	import { tick } from 'svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import { addDays } from '#lib/dayRange.js';
	import { hueOfPerson } from '#lib/personHue.js';
	import { NEEDS_A_DOULA } from '#lib/engagementDetail.js';
	import { compactClock, dayWords, monthOfDay, monthWeeks, WEEKDAYS } from '#lib/scheduleMonth.js';
	import { scheduledVisitParts } from '#lib/dates.js';
	import type { ScheduledVisit } from '#lib/visitSchedule.js';
	import VisitChip from './VisitChip.svelte';

	interface Properties {
		month: string;
		today: string;
		timeZone: string;
		now: Date;
		byDay: ReadonlyMap<string, readonly ScheduledVisit[]>;
		hasManyDoulas: boolean;
		isBusy?: boolean;
		/**
		The day whose Visits the screen draws under a narrow calendar.
		*/
		pickedDay?: string;
		onOpen: (visit: ScheduledVisit) => void;
		onPickDay: (day: string) => void;
		onShowWeek: (day: string) => void;
		/**
		Starts a Visit on a day; absent for a reader who cannot add one.
		*/
		onAddOn?: (day: string) => void;
	}

	let { month, today, timeZone, now, byDay, hasManyDoulas, isBusy = false, pickedDay, onOpen, onPickDay, onShowWeek, onAddOn }: Properties = $props();

	const MOST_VISITS = 3;
	const MOST_DOTS = 3;
	const weeks = $derived(monthWeeks(month));
	const personOf = (visit: ScheduledVisit) => (hasManyDoulas ? visit.staffId : visit.engagementId);
	const firstName = (visit: ScheduledVisit) => visit.clientName.trim().split(/\s+/, 1)[0]!;
	const clockOf = (visit: ScheduledVisit) => scheduledVisitParts(visit.scheduledAt, timeZone, now).clock;
	const visitName = (visit: ScheduledVisit, day: string) => `${visit.clientName}, ${dayWords(day)}, ${clockOf(visit)}${visit.isOffEngagement ? `, ${NEEDS_A_DOULA}` : ''}`;
	const dayLabel = (day: string, count: number) => (count === 0 ? dayWords(day) : `${dayWords(day)}, ${count} ${count === 1 ? 'Visit' : 'Visits'}`);
	const namesOf = (held: readonly ScheduledVisit[]) => (held.length > MOST_VISITS ? held.slice(0, MOST_VISITS - 1) : held);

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

<section class="calendar" aria-label="Month" aria-busy={isBusy}>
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
						{@const stop = day === tabDay ? 0 : -1}
						<td data-day={isInMonth ? day : undefined} class:out={!isInMonth} class:past={day < today} class:now={day === today} class:picked={isInMonth && day === pickedDay}>
							{#if isInMonth}
								{#if onAddOn}
									<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the day itself, a button the size of its cell under the Visits it holds; Button has no cell-sized shape (#3631) -->
									<button type="button" class="day add" data-landing={day} tabindex={stop} aria-label={`Add a Visit, ${dayWords(day)}`} onclick={() => onAddOn(day)} onkeydown={moveFocus} onfocus={() => (focusedDay = day)}>
										<span class="plus" aria-hidden="true"><Icon name="plus" size={16} /></span>
									</button>
								{/if}
								<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a narrow day is one button that covers its cell and picks the day (#3682) -->
								<button type="button" class="day show" data-landing={day} tabindex={stop} aria-pressed={day === pickedDay} aria-label={dayLabel(day, held.length)} onclick={() => onPickDay(day)} onkeydown={moveFocus} onfocus={() => (focusedDay = day)}></button>
							{/if}
							<time datetime={day} aria-current={day === today ? 'date' : undefined}>{Number(day.slice(8))}</time>
							{#each namesOf(held) as visit (visit.visitId)}
								<VisitChip personId={personOf(visit)} needsDoula={visit.isOffEngagement} visitId={visit.visitId} label={visitName(visit, day)} onClick={() => onOpen(visit)}>
									<span class="names"><span class="clock">{compactClock(clockOf(visit))}</span> <span class="who">{firstName(visit)}</span></span>
								</VisitChip>
							{/each}
							{#if held.length > MOST_VISITS}
								<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- the "n more" text link inside a day cell; Button has no cell-sized shape (#3510) -->
								<button type="button" class="more" aria-label={`${held.length - namesOf(held).length} more, ${dayWords(day)}`} onclick={() => onShowWeek(day)}>{held.length - namesOf(held).length} more</button>
							{/if}
							{#if held.length > 0}
								<span class="dots" aria-hidden="true">
									{#if held.length > MOST_DOTS}
										<b>{held.length}</b>
									{:else}
										{#each held as visit (visit.visitId)}<i class={visit.isOffEngagement ? 'needs' : hueOfPerson(personOf(visit))}></i>{/each}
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
		}

		.calendar > * {
			font-size: var(--text-body-size);
		}

		/* Seven columns that share the room, half the smallest step apart. */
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

		@container calendar (min-width: 44rem) {
			th {
				padding-inline: var(--space-2);
				text-align: start;
			}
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

		td.picked {
			box-shadow: inset 0 0 0 var(--border-active) var(--color-primary);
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

		.add,
		.plus {
			display: none;
		}

		.names {
			display: block;
			padding-block: var(--space-1);
		}

		.who {
			font-weight: var(--font-weight-semibold);
		}

		.more {
			position: relative;
			display: none;
			min-block-size: var(--target-min-aa);
			padding: 0 var(--space-1);
			border: 0;
			background: none;
			color: var(--color-on-surface);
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
			background-color: var(--dot-color);
		}

		b {
			color: var(--color-primary);
			font-weight: var(--font-weight-semibold);
			line-height: var(--text-label-leading);
		}

		.needs {
			--dot-color: var(--color-warning);
		}

		.teal {
			--dot-color: var(--color-on-person-teal);
		}

		.blue {
			--dot-color: var(--color-on-person-blue);
		}

		.green {
			--dot-color: var(--color-on-person-green);
		}

		.violet {
			--dot-color: var(--color-on-person-violet);
		}

		.olive {
			--dot-color: var(--color-on-person-olive);
		}

		td :global(.chip),
		.names {
			display: none;
		}

		/* Unavoidable (ADR-0024): a name is one of two presentations of a day's
		   Visits, and nothing intrinsic picks between "a name" and "a dot".
		   44rem is a decided floor: seven days of 93px to 100px, each holding a
		   line whose time and first name of eight letters at 16px sit on one
		   line; a longer name wraps inside its line rather than being cut. */
		@container calendar (min-width: 44rem) {
			table {
				--day-gap: var(--space-1);
			}

			td {
				align-items: stretch;
				aspect-ratio: auto;
				min-block-size: calc(var(--space-6) + 4 * var(--target-min-aa) + 5 * var(--space-1));
				padding: var(--space-1);
			}

			time {
				align-self: start;
			}

			td :global(.chip),
			.names {
				display: block;
			}

			.more {
				display: block;
			}

			.dots,
			.show {
				display: none;
			}

			.add {
				display: flex;
			}

			.plus {
				position: absolute;
				inset-block-start: var(--space-1);
				inset-inline-end: var(--space-1);
				display: grid;
				place-items: center;
				inline-size: var(--space-6);
				block-size: var(--space-6);
				opacity: 0;
			}

			.add:is(:hover, :focus-visible) .plus {
				opacity: 1;
			}

			td.picked {
				box-shadow: none;
			}
		}
	}
</style>
