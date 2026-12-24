<script lang="ts">
	import type { Invoice } from '#lib/invoice.js';
	import { formatCalendarDayNear } from '#lib/dates.js';
	import { workedWords } from '#lib/invoiceHours.js';
	import HourVisits from './HourVisits.svelte';

	/*
	 * The Visits an Invoice covers, or is about to, and the hours of each (#4285).
	 */
	interface Properties {
		visits: NonNullable<Invoice['visits']>;
		timeZone: string;
	}

	let { visits, timeZone }: Properties = $props();

	const rows = $derived(
		visits.map((visit) => ({
			visitId: visit.visitId,
			minutes: visit.minutes,
			kind: visit.kind,
			words: workedWords(visit.minutes, visit.kind),
			when: visit.day && formatCalendarDayNear(visit.day, timeZone),
			at: visit.day,
			name: visit.doulaName
		}))
	);
</script>

<HourVisits visits={rows} hasAvatars={false} />
