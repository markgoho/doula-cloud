<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Status card</h1>
	<p>
		A record read on its own, headed by its answer: the first line carries an icon, the answer and its day, so color is
		never the only cue. The Engagement's Offers and Doula fees draw it.
	</p>

	<section>
		<h2>The four hues, the longest name</h2>
		<StatusCardList>
			<StatusCard
				hue="accent"
				icon="clock-counter-clockwise"
				status="Awaiting a decision"
				day="until Dec 14"
				title="persephone.adeyemi-wollstonecraft@example-birth-collective.org"
				figure="$2,500.00"
				figureNote="offered Dec 7"
			>
				{#snippet foot()}
					<Button label="Withdraw" variant="secondary" size="sm" />
				{/snippet}
			</StatusCard>
			<StatusCard hue="success" icon="check-circle" status="Accepted" day="Oct 30" title="Alexandra Montgomery-Vasquez" figure="$4,250.00" figureNote="offered Oct 24" />
			<StatusCard hue="neutral" icon="x" status="Declined" day="Jul 21" title="Renata Chiamaka Okonkwo-Adeyemi" />
			<StatusCard hue="error" icon="clock-counter-clockwise" status="Expired" day="Jul 27" title="Lena Vasquez" figure="$450.00" figureNote="offered Jul 20" />
			<StatusCard hue="warning" icon="receipt" status="To pay" title="Invoice" figure="$750.00" />
		</StatusCardList>
	</section>

	<section>
		<h2>A record of its own: the title is the link</h2>
		<StatusCardList>
			<StatusCard hue="accent" icon="hand-heart" status="Active" day="since Sep 12, 2026" title="Postpartum" href="/style-guide/status-card" />
			<StatusCard hue="neutral" icon="check-circle" status="Ended" day="Oct 30, 2025" title="persephone.adeyemi-wollstonecraft@example-birth-collective.org" href="/style-guide/status-card" />
		</StatusCardList>
	</section>
</stack-l>
