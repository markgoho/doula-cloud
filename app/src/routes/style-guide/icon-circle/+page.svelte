<script lang="ts">
	import IconCircle from '#lib/components/atoms/IconCircle.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Icon circle</h1>

	<p>
		A filled icon in a circle, where a row or a panel's header has no person to draw an Avatar for.
		Orange is attention and red is overdue money; the words beside it carry the meaning, so the
		circle is hidden from a screen reader.
	</p>

	<section>
		<h2>Tones and sizes</h2>
		<cluster-l space="var(--space-4)" align="center">
			<IconCircle icon="chat-circle" tone="attention" />
			<IconCircle icon="receipt" tone="overdue" />
			<IconCircle icon="signature" />
			<IconCircle icon="calendar-blank" tone="attention" size="lg" />
			<IconCircle icon="receipt" tone="overdue" size="lg" />
			<IconCircle icon="signature" size="lg" />
		</cluster-l>
	</section>
</stack-l>
