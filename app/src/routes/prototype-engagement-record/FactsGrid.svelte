<script lang="ts">
	// PROTOTYPE (#3026), header variants B and D: a ruled strip of facts, label
	// over value. D draws the pregnancy as a line of 42 weeks in the Due cell:
	// how far along, when on call opens, the due date.
	import { formatCalendarDay, formatCalendarDayThisYear } from '#lib/dates.js';

	interface Properties {
		carePhase: string;
		dueDay?: string;
		weeks?: number;
		doulaLabel?: string;
		doulas?: string;
		hasCareLine?: boolean;
		onCallFrom?: string;
		timeZone: string;
		phaseAct?: { label: string; press: () => void };
		onChangeDue?: () => void;
		onManageDoulas?: () => void;
	}

	let { carePhase, dueDay, weeks, doulaLabel, doulas, hasCareLine = false, onCallFrom, timeZone, phaseAct, onChangeDue, onManageDoulas }: Properties = $props();

	const SPAN_DAYS = 42 * 7;
	const DAY_MS = 86_400_000;
	const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);
	const daysBefore = (later: string, earlier: string) => Math.round((utc(later) - utc(earlier)) / DAY_MS);
	const share = (days: number) => `${Math.min(100, Math.max(0, (days / SPAN_DAYS) * 100))}%`;
	const today = new Date().toISOString().slice(0, 10);

	const daysAlong = $derived(dueDay ? 280 - daysBefore(dueDay, today) : 0);
	const onCallDays = $derived(dueDay && onCallFrom ? 280 - daysBefore(dueDay, onCallFrom) : undefined);
	const isCareLineShown = $derived(hasCareLine && dueDay !== undefined && weeks !== undefined);
	const sayDay = (day: string) => formatCalendarDayThisYear(day, timeZone);
</script>

<div class="strip">
	<dl>
		<div>
			<dt>Care phase</dt>
			<dd class="with-act">{carePhase}{#if phaseAct}<button type="button" class="act" onclick={phaseAct.press}>{phaseAct.label}</button>{/if}</dd>
		</div>
		{#if dueDay && isCareLineShown}
			<div class="care">
				<dt>Pregnancy</dt>
				<dd>
					<span class="words">
						<span><b>{weeks} weeks</b></span>
						{#if onCallFrom && onCallDays !== undefined}
							<span class="mid">On call {daysAlong >= onCallDays ? 'since' : 'from'} <time datetime={onCallFrom}>{sayDay(onCallFrom)}</time></span>
						{/if}
						<span class="with-act">Due <b><time datetime={dueDay}>{sayDay(dueDay)}</time></b>{#if onChangeDue}<button type="button" class="act" onclick={onChangeDue}>Change</button>{/if}</span>
					</span>
					<span class="track" aria-hidden="true" style:--along={share(daysAlong)} style:--on-call={onCallDays === undefined ? undefined : share(onCallDays)} style:--due={share(280)}>
						{#if onCallDays !== undefined}<span class="window"></span>{/if}
						<span class="fill"></span>
						<span class="tick"></span>
						<span class="now"></span>
					</span>
				</dd>
			</div>
		{:else if dueDay}
			<div>
				<dt>Due</dt>
				<dd>
					<time datetime={dueDay}>{formatCalendarDay(dueDay)}</time>{#if weeks !== undefined}<span class="more">{weeks} weeks</span>{/if}
				</dd>
			</div>
		{/if}
		{#if doulaLabel && doulas}
			<div class="grows">
				<dt>{doulaLabel}</dt>
				<dd class="with-act">{doulas}{#if onManageDoulas}<button type="button" class="act" onclick={onManageDoulas}>Change</button>{/if}</dd>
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

	.with-act {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-3);
		align-items: baseline;
	}

	dd.with-act {
		justify-content: space-between;
	}

	.act {
		padding: 0;
		font: inherit;
		font-weight: var(--font-weight-normal);
		color: var(--color-primary);
		text-decoration: underline;
		text-underline-offset: 0.2em;
		cursor: pointer;
		background: none;
		border: 0;
	}

	dd {
		margin: 0;
		color: var(--color-on-surface);
		font-weight: var(--font-weight-medium);
		line-height: var(--text-label-leading);
	}

	.more {
		margin-inline-start: var(--space-2);
		color: var(--color-on-surface-variant);
		font-weight: var(--font-weight-normal);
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
		inset-block: calc(-1 * var(--space-1));
	}

	.fill {
		inset-block: 0;
		inset-inline-start: 0;
		inline-size: var(--along);
		background-color: var(--color-on-surface-variant);
	}

	/* The days on call: from when it opens to the end of the line. */
	.window {
		inset-inline: var(--on-call) 0;
		border-inline-start: var(--border-thin) solid var(--color-outline);
		background-color: var(--color-surface-container-high);
	}

	.tick {
		inset-inline-start: var(--due);
		inline-size: var(--border-thin);
		background-color: var(--color-on-surface);
	}

	.now {
		inset-inline-start: calc(var(--along) - var(--border-thin));
		inline-size: calc(2 * var(--border-thin));
		background-color: var(--color-on-surface);
	}

	/* Narrow: each fact is a row, label beside value, ruled between. */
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
