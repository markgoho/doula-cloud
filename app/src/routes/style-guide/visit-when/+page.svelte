<script lang="ts">
	import VisitWhen from '#lib/components/molecules/VisitWhen.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Visit When" />
	<Text
		text="A Visit's day and time on a Staff list: the weekday-led form with its comma, in a time that carries the exact instant. The Schedule and the Engagement page's Visits both draw the When cell with it."
		tone="variant"
	/>

	<stack-l space="var(--space-4)">
		<h2>In a table or on a card: one phrase in tabular figures</h2>
		<stack-l space="var(--space-2)">
			<div><VisitWhen at="2026-11-07T09:00:00-05:00" timeZone="America/New_York" /></div>
			<div><VisitWhen at="2026-11-25T14:00:00-05:00" timeZone="America/New_York" /></div>
			<div><VisitWhen at="2026-12-14T10:30:00-05:00" timeZone="America/New_York" /></div>
		</stack-l>
	</stack-l>

	<stack-l space="var(--space-4)">
		<h2>With a planned end, the same day and the next</h2>
		<stack-l space="var(--space-2)">
			<div><VisitWhen at="2026-11-25T13:00:00-05:00" endAt="2026-11-25T15:00:00-05:00" timeZone="America/New_York" /></div>
			<div><VisitWhen at="2026-12-14T22:00:00-05:00" endAt="2026-12-15T06:00:00-05:00" timeZone="America/New_York" /></div>
		</stack-l>
	</stack-l>

	<stack-l space="var(--space-4)">
		<h2>No instant yet</h2>
		<div><VisitWhen timeZone="America/New_York" /></div>
	</stack-l>
</stack-l>
