<script lang="ts">
	import { whenInWords } from '#lib/visitWhen.js';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import VisitWhenFields from '#lib/components/molecules/VisitWhenFields.svelte';

	let day = $state('2026-12-17');
	let time = $state('14:30');
	let endTime = $state('');
	let saidDay = $state('2026-12-17');
	let saidTime = $state('22:00');
	let saidEnd = $state('06:00');
	let optionalDay = $state('');
	let optionalTime = $state('');
	let optionalEnd = $state('');
</script>

<stack-l space="var(--space-6)">
	<h1>Visit when fields</h1>

	<section>
		<h2>A Visit's day, time and end time</h2>
		<p>
			Three fields side by side, the end optional, the Practice's zone in the hint where the reader's own is another.
			Moving a Visit and adding one ask it the same way.
		</p>
		<StackedForm onSubmit={(event) => event.preventDefault()}>
			<VisitWhenFields dayId="demo-day" timeId="demo-time" endId="demo-end" bind:day bind:time bind:endTime zoneHint="Eastern Time" />
		</StackedForm>
	</section>

	<section>
		<h2>The day said back in words</h2>
		<p>Adding a Visit says the day under the fields, and the day it ends when that is the next one. The line keeps its place while it is empty, so nothing moves when a day is typed.</p>
		<StackedForm onSubmit={(event) => event.preventDefault()}>
			<VisitWhenFields
				dayId="demo-said-day"
				timeId="demo-said-time"
				endId="demo-said-end"
				bind:day={saidDay}
				bind:time={saidTime}
				bind:endTime={saidEnd}
				dayInWords={whenInWords(saidDay, saidTime, saidEnd)}
			/>
		</StackedForm>
	</section>

	<section>
		<h2>Both or neither</h2>
		<p>On a piece of care, a Visit may be added with no day yet, never with one of the two.</p>
		<StackedForm onSubmit={(event) => event.preventDefault()}>
			<VisitWhenFields dayId="demo-optional-day" timeId="demo-optional-time" endId="demo-optional-end" bind:day={optionalDay} bind:time={optionalTime} bind:endTime={optionalEnd} isOptional />
		</StackedForm>
	</section>
</stack-l>
