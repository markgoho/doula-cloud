<script lang="ts">
	/*
	 * A Visit's day and time on a Staff list: "Fri Nov 13, 2:00pm", the form
	 * ADR-0022's 2026-10-24 amendment writes, with the exact instant in a
	 * `<time datetime>`. The Schedule and the Engagement page's Visits both
	 * draw their When cell with it, so the two say it the same way, comma
	 * included, and a planned end follows the start: "Fri Nov 13, 10:00pm to
	 * Sat 6:00am". A Visit with no instant yet says "Not yet scheduled" in plain
	 * text, as `formatScheduledVisit` does.
	 */
	import { formatPlannedVisit } from '#lib/dates.js';

	interface Properties {
		at?: string;
		/**
		The planned end, where there is one (#3935).
		*/
		endAt?: string;
		/**
		The Practice's zone (ADR-0036): the day and the clock are read in it, never the reader's.
		*/
		timeZone: string;
	}

	let { at, endAt, timeZone }: Properties = $props();

	const words = $derived(formatPlannedVisit({ scheduledAt: at, scheduledEndAt: endAt }, timeZone));
</script>

{#if at}
	<time class={{ when: true, wraps: endAt !== undefined }} datetime={at}>{words}</time>
{:else}
	{words}
{/if}

<style>
	@layer components {
		.when {
			white-space: nowrap;
			font-variant-numeric: tabular-nums;
		}

		.wraps {
			white-space: normal;
		}
	}
</style>
