<script lang="ts">
	import HourCards from '#lib/components/molecules/HourCards.svelte';
	import type { HoursBalance } from '#lib/hours.js';

	const balance = (kind: HoursBalance['kind'], boughtMinutes: number, usedMinutes: number): HoursBalance => ({
		kind,
		boughtMinutes,
		usedMinutes,
		leftMinutes: Math.max(0, boughtMinutes - usedMinutes),
		overMinutes: Math.max(0, usedMinutes - boughtMinutes)
	});
</script>

<stack-l space="var(--space-6)">
	<h1>Hour cards</h1>
	<p>Hours left on an Engagement: one card for one rate, and one each for daytime and overnight.</p>

	<section>
		<h2>Daytime and overnight</h2>
		<HourCards balances={[balance('daytime', 1200, 630), balance('overnight', 1440, 960)]} boughtWord="bought" />
	</section>

	<section>
		<h2>One rate, with hours over</h2>
		<HourCards balances={[balance('any', 1200, 1320)]} boughtWord="in all" />
	</section>

	<section>
		<h2>Care ended</h2>
		<HourCards balances={[balance('any', 600_000, 1295)]} boughtWord="included" leftWord="unused" />
	</section>
</stack-l>
