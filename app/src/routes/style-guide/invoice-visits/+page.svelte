<script lang="ts">
	import InvoiceVisits from '#lib/components/molecules/InvoiceVisits.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Invoice visits</h1>
	<p>The Visits an Invoice covers, with the hours of each.</p>

	<InvoiceVisits
		timeZone="America/New_York"
		visits={[
			{ visitId: 'a', kind: 'overnight', minutes: 600, day: '2027-12-03', doulaName: 'Persephone Vandermeulen-Achterberg, CD(DONA)' },
			{ visitId: 'b', kind: 'daytime', minutes: -90, day: '2027-12-05', doulaName: 'Priya Raman' },
			{ visitId: 'c', kind: 'daytime', minutes: 240, doulaName: 'Priya Raman' }
		]}
	/>
</stack-l>
