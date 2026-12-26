<script lang="ts">
	import FindField from './FindField.svelte';

	interface Properties {
		label: string;
		value: string;
		onInput: (value: string) => void;
		onSubmit?: (event: SubmitEvent) => void;
		result?: string;
	}

	let { label, value, onInput, onSubmit, result = '' }: Properties = $props();

	let isTouched = $state(false);

	function type(typed: string) {
		isTouched = true;
		onInput(typed);
	}

	function submit(event: SubmitEvent) {
		if (onSubmit) onSubmit(event);
		else event.preventDefault();
	}
</script>

<!-- typed-work:ignore: a search, with nothing to send. -->
<!-- stacked-form:ignore: one search field beside its label, not a stack of questions -->
<form role="search" novalidate onsubmit={submit}>
	<FindField {label} {value} onInput={type} />
	<p class="visually-hidden" role="status">{isTouched ? result : ''}</p>
</form>

<style>
	@layer components {
		form {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-label) var(--space-3);
		}
	}
</style>
