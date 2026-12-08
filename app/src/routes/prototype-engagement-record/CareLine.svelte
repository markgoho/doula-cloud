<script lang="ts">
	// PROTOTYPE (#3026), header variant D: the ruled strip, with the pregnancy drawn
	// as a line of 42 weeks: how far along, when on call opens, the due date.
	import { formatCalendarDayThisYear as formatDay } from '#lib/dates.js';

	interface Properties {
		carePhase: string;
		dueDay?: string;
		weeks?: number;
		doulaLabel?: string;
		doulas?: string;
		onCallFrom?: string;
		timeZone: string;
	}

	let { carePhase, dueDay, weeks, doulaLabel, doulas, onCallFrom, timeZone }: Properties = $props();
	const formatCalendarDayThisYear = (day: string) => formatDay(day, timeZone);

	const SPAN_WEEKS = 42;
	const DAY_MS = 86_400_000;

	function utc(day: string): number {
		return Date.parse(`${day}T00:00:00Z`);
	}

	const daysAlong = $derived(dueDay ? 280 - Math.round((utc(dueDay) - utc(new Date().toISOString().slice(0, 10))) / DAY_MS) : 0);
	const share = (days: number) => `${Math.min(100, Math.max(0, (days / (SPAN_WEEKS * 7)) * 100))}%`;
	const onCallDays = $derived(dueDay && onCallFrom ? 280 - Math.round((utc(dueDay) - utc(onCallFrom)) / DAY_MS) : undefined);
	const isOnCallOpen = $derived(onCallDays !== undefined && daysAlong >= onCallDays);
</script>

<div class="strip">
	<dl>
		<div>
			<dt>Care phase</dt>
			<dd>{carePhase}</dd>
		</div>
		{#if dueDay && weeks !== undefined}
			<div class="care">
				<dt>Pregnancy</dt>
				<dd>
					<span class="words">
						<span><b>{weeks} weeks</b></span>
						{#if onCallFrom}
							<span class="mid">On call {isOnCallOpen ? 'since' : 'from'} <time datetime={onCallFrom}>{formatCalendarDayThisYear(onCallFrom)}</time></span>
						{/if}
						<span>Due <b><time datetime={dueDay}>{formatCalendarDayThisYear(dueDay)}</time></b></span>
					</span>
					<span class="track" aria-hidden="true" style:--along={share(daysAlong)} style:--on-call={onCallDays === undefined ? undefined : share(onCallDays)} style:--due={share(280)}>
						{#if onCallDays !== undefined}<span class="window"></span>{/if}
						<span class="fill"></span>
						<span class="tick due"></span>
						<span class="now"></span>
					</span>
				</dd>
			</div>
		{:else if dueDay}
			<div>
				<dt>Due</dt>
				<dd><time datetime={dueDay}>{formatCalendarDayThisYear(dueDay)}</time></dd>
			</div>
		{/if}
		{#if doulaLabel && doulas}
			<div class="grows">
				<dt>{doulaLabel}</dt>
				<dd>{doulas}</dd>
			</div>
		{/if}
	</dl>
</div>

<style>
	.strip {
		container-type: inline-size;
		border-block: var(--border-thin) solid var(--color-outline-variant);
		overflow: clip;
	}

	dl {
		display: flex;
		flex-wrap: wrap;
		margin: 0;
		margin-inline-start: calc(-1 * var(--space-4) - var(--border-thin));
		font-size: var(--text-body-sm-size);
	}

	dl > div {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
		min-inline-size: 0;
		padding-block: var(--space-3);
		padding-inline: var(--space-4);
		border-inline-start: var(--border-thin) solid var(--color-outline-variant);
	}

	dl > .grows {
		flex: 1 1 16ch;
	}

	dl > .care {
		flex: 3 1 28rem;
	}

	dt {
		color: var(--color-on-surface-muted);
		line-height: var(--text-label-leading);
		white-space: nowrap;
	}

	dd {
		margin: 0;
		color: var(--color-on-surface);
		font-weight: var(--font-weight-medium);
		line-height: var(--text-label-leading);
	}

	.care dd {
		display: grid;
		gap: var(--space-2);
		font-weight: var(--font-weight-normal);
	}

	.words {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		column-gap: var(--space-4);
		color: var(--color-on-surface-variant);
	}

	b {
		color: var(--color-on-surface);
		font-weight: var(--font-weight-medium);
	}

	.track {
		position: relative;
		display: block;
		block-size: var(--space-1);
		background-color: var(--color-surface-container-highest);
	}

	.fill,
	.window,
	.tick,
	.now {
		position: absolute;
		inset-block: 0;
	}

	.fill {
		inset-inline-start: 0;
		inline-size: var(--along);
		background-color: var(--color-on-surface-variant);
	}

	/* The days on call: from when it opens to the end of the line. */
	.window {
		inset-inline: var(--on-call) 0;
		inset-block: calc(-1 * var(--space-1));
		border-inline-start: var(--border-thin) solid var(--color-outline);
		background-color: var(--color-surface-container-high);
	}

	.tick {
		inset-block: calc(-1 * var(--space-1));
		inset-inline-start: var(--due);
		inline-size: var(--border-thin);
		background-color: var(--color-on-surface);
	}

	.now {
		inset-block: calc(-1 * var(--space-1));
		inset-inline-start: calc(var(--along) - var(--border-thin));
		inline-size: calc(2 * var(--border-thin));
		background-color: var(--color-on-surface);
	}

	@container (max-width: 34rem) {
		dl {
			display: grid;
			grid-template-columns: max-content 1fr;
			margin-inline-start: 0;
		}

		dl > div {
			display: grid;
			grid-column: 1 / -1;
			grid-template-columns: subgrid;
			column-gap: var(--space-4);
			padding-block: var(--space-2);
			padding-inline: 0;
			border-inline-start: 0;
		}

		dl > div + div {
			border-block-start: var(--border-thin) solid var(--color-outline-variant);
		}

		dl > .care {
			display: flex;
		}

		.mid {
			display: none;
		}
	}
</style>
