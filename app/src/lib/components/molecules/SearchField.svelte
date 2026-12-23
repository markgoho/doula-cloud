<!--
	A list's search, in the one shape every list draws it (#4344): a label
	that is always visible, beside the field where the row holds both and
	above it where it does not, and a clear control once there is text.

	`page` is for a search the list sends when asked: the magnifier at the
	field's end is its submit button, and Enter submits too. `list` applies
	as a person types, so its magnifier is decoration. The pause before it
	applies is the caller's own, since each list reads its results its own way.

	`result` is what the search found, in a few words, and is announced once
	the person has typed or cleared.
-->
<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';

	interface Properties {
		label: string;
		value: string;
		onInput: (value: string) => void;
		size?: 'page' | 'list';
		/**
		The `page` size's send. It owns `preventDefault()`.
		*/
		onSubmit?: (event: SubmitEvent) => void;
		/**
		Runs after the clear control has emptied the field.
		*/
		onClear?: () => void;
		result?: string;
	}

	let { label, value, onInput, size = 'list', onSubmit, onClear, result = '' }: Properties = $props();

	const id = $props.id();
	let form = $state<HTMLFormElement>();
	let isTouched = $state(false);

	function type(typed: string) {
		isTouched = true;
		onInput(typed);
	}

	function clear() {
		form!.querySelector('input')!.focus();
		type('');
		onClear?.();
	}

	function submit(event: SubmitEvent) {
		if (onSubmit) onSubmit(event);
		else event.preventDefault();
	}
</script>

{#snippet controls()}
	{#if value !== ''}
		<Button label="Clear search" icon="x" iconOnly variant="bare" onClick={clear} />
	{/if}
	{#if size === 'page'}
		<Button label="Search" icon="magnifying-glass" iconOnly variant="text" type="submit" />
	{/if}
{/snippet}

<!-- stacked-form:ignore: one search field beside its label, not a stack of questions -->
<form role="search" novalidate onsubmit={submit} bind:this={form}>
	<label for={id}>{label}</label>
	<div class="field">
		<TextInput
			{id}
			pill
			isGlassless={size === 'page'}
			type="search"
			enterkeyhint="search"
			maxlength={100}
			autocomplete="off"
			{value}
			onInput={type}
			end={controls}
			endTargets={size === 'page' ? 2 : 1}
		/>
	</div>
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

		label {
			font-weight: var(--font-weight-medium);
			color: var(--color-on-surface);
		}

		/* The narrowest a name is worth typing into beside two 44px targets;
		   under it the field takes the line below its label. */
		.field {
			flex: 1 1 calc(28 * var(--digit-width));
			min-inline-size: 0;
			max-inline-size: calc(44 * var(--digit-width));
		}
	}
</style>
