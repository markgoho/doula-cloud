<script lang="ts">
	import HoursToBill from '#lib/components/molecules/HoursToBill.svelte';
	import type { InvoiceHours } from '#lib/invoiceHours.js';

	const timeZone = 'America/New_York';
	const hours: InvoiceHours = {
		visits: [
			{ visitId: 'a', kind: 'daytime', minutes: 240, day: '2027-12-03', doulaName: 'Persephone Vandermeulen-Achterberg, CD(DONA)' },
			{ visitId: 'b', kind: 'overnight', minutes: 600, day: '2027-12-05', doulaName: 'Priya Raman' },
			{ visitId: 'c', kind: 'daytime', minutes: -90, doulaName: 'Priya Raman' }
		],
		missing: [{ visitId: 'd', day: '2027-12-09', doulaName: 'Persephone Vandermeulen-Achterberg, CD(DONA)' }],
		totals: [
			{ kind: 'daytime', minutes: 150, overMinutes: 0, amountCents: 10_000 },
			{ kind: 'overnight', minutes: 600, overMinutes: 480, amountCents: 125_000 }
		],
		hoursCents: 135_000,
		amountCents: 100_000,
		unbilledCents: 100_000
	};
	const nothing: InvoiceHours = { visits: [], missing: [], totals: [], hoursCents: 0, amountCents: 0, unbilledCents: 100_000 };
</script>

<stack-l space="var(--space-6)">
	<h1>Hours to bill</h1>
	<p>What an Invoice filled in from the hours worked would bill.</p>

	<section>
		<h2>Two rates, a missing length, held to what is left</h2>
		<stack-l><HoursToBill {hours} {timeZone} /></stack-l>
	</section>

	<section>
		<h2>Nothing to bill</h2>
		<stack-l><HoursToBill hours={nothing} {timeZone} /></stack-l>
	</section>
</stack-l>
