<!-- PROTOTYPE (#4427): the question box, with the refusals the page itself can make. -->
<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import Textarea from '$ui/atoms/Textarea.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import { LIMIT, ask } from './ask.svelte.js';

	let { label = 'Your question', hint, id = 'question', rows = 3 }: { label?: string; hint?: string; id?: string; rows?: number } = $props();
	// The count shows once it is close, so an empty box sets no target.
	const isNear = $derived([...ask.draft].length > LIMIT - 100);
</script>

<form
	class="stack-l"
	novalidate
	onsubmit={(event) => {
		event.preventDefault();
		ask.submit();
	}}
>
	<LabeledField {id} {label} {hint} error={ask.error}>
		{#snippet children({ id: fieldId, describedBy, invalid })}
			<Textarea
				id={fieldId}
				{describedBy}
				{invalid}
				{rows}
				name="question"
				maxLength={isNear ? LIMIT : undefined}
				value={ask.draft}
				onInput={(next) => (ask.draft = next)}
			/>
		{/snippet}
	</LabeledField>
	<Button label="Ask" type="submit" size="lg" loading={ask.isWriting} />
</form>

<style>
	form {
		gap: var(--space-4);
	}
</style>
