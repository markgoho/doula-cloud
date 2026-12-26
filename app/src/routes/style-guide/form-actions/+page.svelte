<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Form actions</h1>

	<section>
		<h2>Continue and Cancel</h2>
		<p>
			A form's closing row of acts: the submit and its Cancel side by side, wrapping where the
			container runs out. Each Button fills a narrow container by itself, so on a phone they
			stand one to a line.
		</p>
		<StackedForm onSubmit={(event) => event.preventDefault()}>
			<FormActions>
				<Button label="Continue" type="submit" />
				<Button label="Cancel" variant="secondary" />
			</FormActions>
		</StackedForm>
	</section>

	<section>
		<h2>The check-your-answers step</h2>
		<p>Three acts, the longest label first: they wrap between acts, never inside a label.</p>
		<FormActions>
			<Button label="Confirm and record" />
			<Button label="Change" variant="secondary" />
			<Button label="Cancel" variant="secondary" />
		</FormActions>
	</section>

	<section>
		<h2>Cancel on a page of its own</h2>
		<p>A link to the screen the page was opened from, drawn as the secondary Button.</p>
		<FormActions cancelHref="/style-guide">
			<Button label="Save payment terms" />
		</FormActions>
	</section>
</stack-l>
