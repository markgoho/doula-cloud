<script lang="ts">
	import OnCallDoulas from '#lib/components/molecules/OnCallDoulas.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	const ROWAN = { staffId: 'a', name: 'Rowan Petrosyan' };
	const JOSS = { staffId: 'b', name: 'Joss Adeyemi' };
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="On call Doulas" />
	<Text
		text="Who is on call for one birth tonight, under the Client's name: &quot;On call&quot;, then each Doula's circle before the Doula's name. The reader is &quot;You&quot;."
		tone="variant"
	/>

	<stack-l space="var(--space-4)">
		<h2>One Doula</h2>
		<div><OnCallDoulas doulas={[ROWAN]} /></div>
	</stack-l>

	<stack-l space="var(--space-4)">
		<h2>Two Doulas, one of them the reader</h2>
		<div><OnCallDoulas doulas={[JOSS, ROWAN]} readerId="b" /></div>
	</stack-l>

	<stack-l space="var(--space-4)">
		<h2>With a number to call</h2>
		<div><OnCallDoulas doulas={[{ ...ROWAN, phone: '+15855550142' }]} canCall /></div>
	</stack-l>
</stack-l>
