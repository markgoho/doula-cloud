<!--
@component
The last section of a state's page: who made it, and Medicaid billing. New York's page has its own,
since that is where billing starts.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';

	let { state }: { state: string } = $props();
</script>

<PageSection heading={`Billing ${state} Medicaid from DoulaCloud`}>
	<p>
		I'm Mark, and I make DoulaCloud, software for running a doula business. Medicaid billing is built into it
		and included in <a href="/pricing">the price</a>. New York comes first, and I'm turning it on for one
		practice at a time after
		DoulaCloud opens in January 2027. If you bill Medicaid in {state}, or want to start,
		<a href="mailto:hello@doula.cloud">email me</a> now.
	</p>
	<p>
		For a client with private insurance, DoulaCloud makes a superbill, the itemized receipt your client sends
		to the insurance company to ask for money back.
	</p>
</PageSection>
