<!--
@component
What TRICARE pays, the same in every state, under the question a person in this state would ask.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';

	let { state }: { state: string } = $props();
</script>

<PageSection heading={`Does TRICARE pay for a doula in ${state}?`}>
	<p>
		Yes. TRICARE, the health plan for military families,
		<a href="https://tricare.mil/FAQs/General/GEN_Doula?utm_source=doula.cloud&amp;utm_medium=referral">pays for birth doulas</a> in every state. You
		have to meet its requirements and sign an agreement with it first, and it doesn't pay if the birth is in
		a military hospital, or without a provider TRICARE has approved. It's a trial that started on January 1, 2022 and runs until December 31, 2031.
	</p>
</PageSection>
