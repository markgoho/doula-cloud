<script lang="ts">
	import UrgentCall from '#lib/components/molecules/UrgentCall.svelte';

	const longestLine = 'Labor, bleeding, waters breaking, or anything that worries you after nine at nig';
	const unbroken = 'contractions-every-five-minutes-for-an-hour-or-waters-breaking-or-heavy-bleeding';
</script>

<stack-l space="var(--space-6)">
	<h1>Urgent call</h1>

	<section>
		<h2>The number and the Practice's line, at its longest</h2>
		<UrgentCall phone="+15855550142" line={longestLine} />
	</section>

	<section>
		<h2>Another country's number, and a line with no space in it</h2>
		<UrgentCall phone="+442079460958" line={unbroken} />
	</section>

	<section>
		<h2>After a loss: the number with no line</h2>
		<UrgentCall phone="+15855550142" />
	</section>

	<section>
		<h2>No number set: 911 alone</h2>
		<UrgentCall />
	</section>
</stack-l>
