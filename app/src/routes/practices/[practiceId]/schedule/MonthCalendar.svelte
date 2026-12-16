<script lang="ts">
	/*
	 * The month beside the list (ADR-0077, #3510). A real table: a column
	 * heading for each weekday, a cell for each day, and each cell's Visits as
	 * buttons. Where the cells are wide enough a day holds up to two Visits by
	 * the Client's first name, in the hue of the person who holds it, and "n
	 * more" past that; where they are not, a day with Visits shows a dot for
	 * each (a number past three) and the day itself is the one button, which
	 * moves the list to it. Which of the two is a query on this component's own
	 * width, never the device.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import { hueOfPerson } from '#lib/personHue.js';
	import { dayWords, monthTitle, monthWeeks, WEEKDAYS } from '#lib/scheduleMonth.js';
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
	}

	let { month, today, timeZone, now, byDay, hasManyDoulas, isBusy = false, isCurrentMonth, onPage, onToday, onOpen, onShowDay }: Properties = $props();

	const MOST_NAMES = 2;
	const MOST_DOTS = 3;
	const weeks = $derived(monthWeeks(month));
	const personOf = (visit: ScheduledVisit) => (hasManyDoulas ? visit.staffId : visit.engagementId);
	const firstName = (visit: ScheduledVisit) => visit.clientName.trim().split(/\s+/, 1)[0]!;
	const visitName = (visit: ScheduledVisit, day: string) =>
		`${visit.clientName}, ${dayWords(day)}, ${scheduledVisitParts(visit.scheduledAt, timeZone, now).clock}`;
	const dayLabel = (day: string, count: number) => `${dayWords(day)}, ${count} ${count === 1 ? 'Visit' : 'Visits'}`;
	const namesOf = (held: readonly ScheduledVisit[]) => (held.length > MOST_NAMES ? held.slice(0, MOST_NAMES - 1) : held);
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
	<table>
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
						<td class:out={!isInMonth} class:past={day < today} class:now={day === today}>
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
								<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- an empty button that covers the day cell on a phone, where the cell holds dots and no text (#3510) -->
								<button type="button" class="day" aria-label={dayLabel(day, held.length)} onclick={() => onShowDay(day)}></button>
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
			block-size: 100%;
			min-block-size: 0;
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
		}

		.moves {
			display: flex;
			align-items: center;
			gap: var(--space-2);
		}

		table {
			flex: 1;
			display: grid;
			grid-template-rows: auto minmax(0, 1fr);
			inline-size: 100%;
			min-block-size: 0;
			border-collapse: separate;
		}

		thead,
		tbody {
			display: grid;
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-1);
		}

		tr {
			display: grid;
			grid-template-columns: repeat(7, minmax(0, 1fr));
			gap: var(--space-1);
			min-block-size: 0;
		}

		tbody {
			grid-auto-rows: minmax(var(--calendar-row-min, var(--space-12)), 1fr);
			min-block-size: 0;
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
			align-items: stretch;
			gap: var(--space-1);
			min-inline-size: 0;
			min-block-size: 0;
			padding: var(--space-1);
			overflow: hidden;
			border-radius: var(--radius-card);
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
			display: grid;
			place-items: center;
			flex: none;
			align-self: start;
			min-inline-size: var(--space-6);
			block-size: var(--space-6);
			border-radius: var(--radius-pill);
			font-variant-numeric: tabular-nums;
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

		.name {
			display: none;
			min-inline-size: 0;
			padding: 0 var(--space-2);
			border: 0;
			border-radius: var(--space-2);
			background-color: var(--chip-bg);
			color: var(--chip-fg);
			line-height: var(--text-label-leading);
			text-align: start;
			text-overflow: ellipsis;
			white-space: nowrap;
			overflow: hidden;
			cursor: pointer;
		}

		.more {
			display: none;
			padding: 0 var(--space-2);
			border: 0;
			background: none;
			color: var(--color-on-surface-variant);
			font-weight: var(--font-weight-semibold);
			text-align: start;
			cursor: pointer;
		}

		.more:hover {
			text-decoration: underline;
		}

		.dots {
			display: flex;
			align-items: center;
			justify-content: center;
			gap: var(--space-1);
			min-block-size: var(--space-4);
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
			text-align: center;
		}

		.day {
			position: absolute;
			inset: 0;
			border: 0;
			border-radius: inherit;
			background: none;
			cursor: pointer;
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

		/* Unavoidable (ADR-0024): a name is one of two presentations of a day's
		   Visits, and nothing intrinsic picks between "a name" and "a dot". 38rem
		   is a decided floor: seven cells of about 80px, which hold the first name
		   of a Client at 16px. */
		@container calendar (min-width: 38rem) {
			.name,
			.more {
				display: block;
			}

			.dots,
			.day {
				display: none;
			}

			td {
				padding: var(--space-1) var(--space-2);
			}

			tbody {
				grid-auto-rows: minmax(0, 1fr);
			}
		}
	}
</style>
