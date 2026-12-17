<script lang="ts">
	/*
	 * The week as seven days side by side (#3682), each with its Visits as
	 * cards: the time, the Client's whole name, and the Doula, or the kind of
	 * Visit where there is one Doula. A day has a way to add a Visit on it.
	 * Where the week is too narrow for seven columns the days stack, a query
	 * on this component's own width and never the device.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
import Heading from '#lib/components/atoms/Heading.svelte';
	import { scheduledVisitParts } from '#lib/dates.js';
	import { NEEDS_A_DOULA, visitTypeLabel } from '#lib/engagementDetail.js';
	import { dayWords, weekdayAndDate } from '#lib/scheduleMonth.js';
	import type { ScheduledVisit } from '#lib/visitSchedule.js';
	import VisitChip from './VisitChip.svelte';

	interface Properties {
		days: readonly string[];
		today: string;
		timeZone: string;
		now: Date;
		byDay: ReadonlyMap<string, readonly ScheduledVisit[]>;
		hasManyDoulas: boolean;
		isBusy?: boolean;
		onOpen: (visit: ScheduledVisit) => void;
		/**
		Starts a Visit on a day; absent for a reader who cannot add one.
		*/
		onAddOn?: (day: string) => void;
	}

	let { days, today, timeZone, now, byDay, hasManyDoulas, isBusy = false, onOpen, onAddOn }: Properties = $props();

	const clockOf = (visit: ScheduledVisit) => scheduledVisitParts(visit.scheduledAt, timeZone, now).clock;
	const firstName = (name: string) => name.trim().split(/\s+/, 1)[0]!;
	const lastLine = (visit: ScheduledVisit) => {
		if (!hasManyDoulas) return visitTypeLabel(visit.type);
		return visit.isOffEngagement ? NEEDS_A_DOULA : firstName(visit.staffName);
	};
</script>

<section class="week" aria-label="Week" aria-busy={isBusy}>
	<ol>
		{#each days as day (day)}
			{@const { weekday, date } = weekdayAndDate(day)}
			<li class:now={day === today} class:past={day < today}>
				<div class="head">
					<span class="sr"><Heading level={2} text={dayWords(day)} /></span>
					<span class="weekday" aria-hidden="true">{weekday}</span>
					<time datetime={day} aria-hidden="true" aria-current={day === today ? 'date' : undefined}>{date}</time>
				</div>
				<ul>
					{#each byDay.get(day) ?? [] as visit, index (visit.visitId)}
						<li>
							<VisitChip
								personId={hasManyDoulas ? visit.staffId : visit.engagementId}
								visitId={visit.visitId}
								needsDoula={visit.isOffEngagement}
								landing={index === 0 ? day : undefined}
								label={`${visit.clientName}, ${dayWords(day)}, ${clockOf(visit)}${visit.isOffEngagement ? `, ${NEEDS_A_DOULA}` : ''}`}
								onClick={() => onOpen(visit)}
							>
								<span class="card">
									<span class="clock">{clockOf(visit)}</span>
									<span class="client">{visit.clientName}</span>
									<span class="last">{lastLine(visit)}</span>
								</span>
							</VisitChip>
						</li>
					{/each}
				</ul>
				{#if onAddOn}
					<div class="add"><Button label={`Add a Visit, ${dayWords(day)}`} icon="plus" iconOnly variant="text" onClick={() => onAddOn(day)} /></div>
				{/if}
			</li>
		{/each}
	</ol>
</section>

<style>
	@layer components {
		.week {
			container: week / inline-size;
		}

		.week > * {
			font-size: var(--text-body-size);
		}

		ol,
		ul {
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		ol {
			gap: var(--space-3);
		}

		ol > li {
			position: relative;
			display: flex;
			flex-direction: column;
			gap: var(--space-2);
			min-inline-size: 0;
			padding: var(--space-3);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.head {
			display: flex;
			align-items: center;
			gap: var(--space-2);
			margin: 0;
			padding-inline-end: var(--hit-target-min);
			font: inherit;
		}

		.sr {
			position: absolute;
			clip-path: inset(50%);
		}

		.past > .head {
			color: var(--color-on-surface-muted);
		}

		time {
			display: grid;
			place-items: center;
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

		.card {
			display: flex;
			flex-direction: column;
			padding-block: var(--space-2);
		}

		.client {
			font-weight: var(--font-weight-semibold);
		}

		.add {
			position: absolute;
			inset-block-start: 0;
			inset-inline-end: 0;
			display: flex;
			justify-content: center;
		}

		/* Unavoidable (ADR-0024): seven days side by side, or stacked, are the
		   two arrangements of a week, and nothing intrinsic picks between them.
		   62rem is a decided floor: seven columns of at least 8.5rem and their
		   gaps, each holding a whole name that wraps rather than being cut. */
		@container week (min-width: 62rem) {
			ol {
				display: grid;
				grid-template-columns: repeat(7, minmax(0, 1fr));
				align-items: stretch;
			}

			ol > li {
				padding: var(--space-2);
			}

			.head {
				padding-inline-end: 0;
			}

			.add {
				position: static;
			}
		}
	}
</style>
