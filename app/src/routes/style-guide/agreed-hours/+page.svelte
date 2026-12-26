<script lang="ts">
	import AgreedHours from '#lib/components/molecules/AgreedHours.svelte';
	import type { AddedHours } from '#lib/addedHours.js';

	const agreed = (id: string, minutes: number, overnightMinutes?: number, amountCents?: number): AddedHours => ({
		id,
		state: 'agreed',
		minutes,
		overnightMinutes,
		amountCents,
		added: { at: '2026-12-20T15:00:00Z', by: 'Renata Alvarez' },
		agreed: { at: '2026-12-22T15:00:00Z', by: 'Anne-Marie Ochieng-Whitfield' },
		terms: []
	});
	const fetchPdf = () => Promise.resolve(new Blob(['PDF']));
</script>

<stack-l space="var(--space-6)">
	<h1>Agreed hours</h1>
	<p>Care a Client agreed to after the Contract was signed, each part with its own signed PDF.</p>

	<section>
		<h2>Two sets</h2>
		<AgreedHours hours={[agreed('one', 600, 480, 89_000), agreed('two', 60, 0, 4500)]} timeZone="America/New_York" {fetchPdf} />
	</section>

	<section>
		<h2>Care at one price</h2>
		<AgreedHours hours={[{ ...agreed('four', 0, undefined, 90_000), minutes: undefined, description: '5 more visits, 3 hours each' }]} timeZone="America/New_York" {fetchPdf} />
	</section>

	<section>
		<h2>For a contractor: no price and no PDF</h2>
		<AgreedHours hours={[agreed('three', 600)]} timeZone="America/New_York" />
	</section>
</stack-l>
