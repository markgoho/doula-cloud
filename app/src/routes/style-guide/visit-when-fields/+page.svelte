<script lang="ts">
	import { dayWords } from '#lib/scheduleMonth.js';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import VisitWhenFields from '#lib/components/molecules/VisitWhenFields.svelte';

	let day = $state('2026-12-17');
	let time = $state('14:30');
	let saidDay = $state('2026-12-17');
	let saidTime = $state('');
	let optionalDay = $state('');
	let optionalTime = $state('');
</script>

<stack-l space="var(--space-6)">
	<h1>Visit when fields</h1>

	<section>
		<h2>A Visit's day and time</h2>
		<p>
			Two fields side by side, the Practice's zone in the hint where the reader's own is another.
			Moving a Visit and adding one ask it the same way.
		</p>
		<StackedForm onSubmit={(event) => event.preventDefault()}>
			<VisitWhenFields dayId="demo-day" timeId="demo-time" bind:day bind:time zoneHint="Eastern Time" />
		</StackedForm>
	</section>

	<section>
		<h2>The day said back in words</h2>
		<p>Adding a Visit says the day under the pair. The line keeps its place while it is empty, so nothing moves when a day is typed.</p>
		<StackedForm onSubmit={(event) => event.preventDefault()}>
			<VisitWhenFields
				dayId="demo-said-day"
				timeId="demo-said-time"
				bind:day={saidDay}
				bind:time={saidTime}
				dayInWords={saidDay ? dayWords(saidDay) : ''}
			/>
		</StackedForm>
	</section>

	<section>
		<h2>Both or neither</h2>
		<p>On a piece of care, a Visit may be added with no day yet, never with one of the two.</p>
		<StackedForm onSubmit={(event) => event.preventDefault()}>
			<VisitWhenFields dayId="demo-optional-day" timeId="demo-optional-time" bind:day={optionalDay} bind:time={optionalTime} isOptional />
		</StackedForm>
	</section>
</stack-l>
