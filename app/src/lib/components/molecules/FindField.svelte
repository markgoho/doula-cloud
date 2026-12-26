<script lang="ts">
	/*
	 * A labeled box to type a search in, with a clear button once it holds
	 * something. `SearchField` is it as a search of its own; a question whose
	 * answers are typed to find (`RadioGroup`) holds it inside its form.
	 */
	import Button from '#lib/components/atoms/Button.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';

	interface Properties {
		label: string;
		value: string;
		onInput: (value: string) => void;
		id?: string;
		/**
		The id of the refusal of the question this finds an answer to.
		*/
		errorId?: string;
	}

	const generatedId = $props.id();

	let { label, value, onInput, id = generatedId, errorId }: Properties = $props();

	let field = $state<HTMLElement>();

	function clear() {
		field!.querySelector('input')!.focus();
		onInput('');
	}
</script>

<label for={id}>{label}</label>
<div class="field" bind:this={field}>
	<TextInput
		{id}
		pill
		type="search"
		enterkeyhint="search"
		maxlength={100}
		autocomplete="off"
		invalid={errorId !== undefined}
		describedBy={errorId}
		{value}
		{onInput}
	>
		{#snippet end()}
			{#if value !== ''}
				<Button label="Clear search" icon="x" iconOnly variant="bare" onClick={clear} />
			{/if}
		{/snippet}
	</TextInput>
</div>

<style>
	@layer components {
		label {
			font-weight: var(--font-weight-medium);
			color: var(--color-on-surface);
		}

		.field {
			flex: 1 1 calc(28 * var(--digit-width));
			min-inline-size: 0;
			max-inline-size: calc(44 * var(--digit-width));
		}
	}
</style>
