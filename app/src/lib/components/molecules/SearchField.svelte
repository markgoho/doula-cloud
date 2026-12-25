<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';

	interface Properties {
		label: string;
		value: string;
		onInput: (value: string) => void;
		size?: 'page' | 'list';
		onSubmit?: (event: SubmitEvent) => void;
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

<!-- typed-work:ignore: a search, with nothing to send. -->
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

		.field {
			flex: 1 1 calc(28 * var(--digit-width));
			min-inline-size: 0;
			max-inline-size: calc(44 * var(--digit-width));
		}
	}
</style>
