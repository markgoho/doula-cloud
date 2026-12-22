<script lang="ts">
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Status card list</h1>
	<p>The grid the status cards stand in: as many columns as the pane holds at 21rem each, one on a phone.</p>

	<section>
		<h2>Three cards</h2>
		<StatusCardList>
			<StatusCard hue="accent" icon="clock-counter-clockwise" status="Not paid yet" title="Lena Vasquez" figure="$450.00" figureNote="on this work since Oct 30" />
			<StatusCard hue="success" icon="check-circle" status="Paid" day="Nov 2" title="Marisol Ortiz" figure="$600.00" figureNote="Sep 2 to Oct 24" />
			<StatusCard hue="success" icon="check-circle" status="Paid" day="Nov 9" title="Alexandra Montgomery-Vasquez" figure="$4,250.00" figureNote="Jun 2 to Sep 14" />
		</StatusCardList>
	</section>
</stack-l>
