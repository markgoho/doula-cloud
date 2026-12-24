<script lang="ts">
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import VisitSaveActs from '#lib/components/molecules/VisitSaveActs.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Visit save acts</h1>

	<section>
		<h2>Save and Cancel</h2>
		<p>How a form that gives a Doula a Visit ends.</p>
		<StackedForm onSubmit={(event) => event.preventDefault()}>
			<VisitSaveActs label="Add a Visit" anywayLabel="Add anyway" onCancel={() => {}} />
		</StackedForm>
	</section>

	<section>
		<h2>The Doula has another Visit then</h2>
		<p>Nothing is saved yet. The warning takes focus, and the save becomes the one that allows it.</p>
		<StackedForm onSubmit={(event) => event.preventDefault()}>
			<VisitSaveActs
				label="Add a Visit"
				anywayLabel="Add anyway"
				overlapWarning="Overlaps another Visit: Persephone Vandermeulen-Achterberg, Mon Dec 28, 10:00pm to Tue 6:00am"
				onCancel={() => {}}
			/>
		</StackedForm>
	</section>
</stack-l>
