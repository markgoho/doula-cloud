<script lang="ts">
	import DateStepper from '#lib/components/molecules/DateStepper.svelte';

	let dates = $state('December 2026');
	let steps = $state(0);
	const months = ['December 2026', 'January 2027', 'February 2027'];

	function step(event: MouseEvent, direction: 'earlier' | 'later') {
		event.preventDefault();
		steps = Math.min(months.length - 1, Math.max(0, steps + (direction === 'later' ? 1 : -1)));
		dates = months[steps] ?? dates;
	}
</script>

<stack-l space="var(--space-6)">
	<h1>Date stepper</h1>

	<p>
		The dates a screen shows and one step each way (#3669, #3682): On call and the Schedule draw it
		the same. Each arrow is a link to the dates it leads to; an arrow with nowhere to go stays in the
		tab order and says so with <code>aria-disabled</code>.
	</p>

	<section>
		<h2>A month, stepping at the ends</h2>
		<DateStepper
			label="Dates shown"
			{dates}
			earlier={{ href: '#earlier', label: 'Earlier month', isDisabled: steps === 0 }}
			later={{ href: '#later', label: 'Later month', isDisabled: steps === months.length - 1 }}
			onStep={step}
		/>
	</section>

	<section>
		<h2>A week</h2>
		<DateStepper
			label="Dates shown"
			dates="Dec 13 to Dec 19"
			earlier={{ href: '#earlier-week', label: 'Earlier week' }}
			later={{ href: '#later-week', label: 'Later week' }}
			onStep={(event) => event.preventDefault()}
		/>
	</section>
</stack-l>
