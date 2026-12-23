<script lang="ts">
	/*
	 * The question around a group of choices: GOV.UK's fieldset, legend,
	 * hint and one refusal for the whole group. `RadioGroup` and
	 * `CheckboxGroup` put their options inside it, so the two kinds of
	 * question on one form keep one rhythm.
	 */
	import type { Snippet } from 'svelte';
	import Link from '../atoms/Link.svelte';
	import type { ErrorLink } from '../../formErrors.js';

	interface Properties {
		legend?: string;
		/*
		 * The legend names the group for a screen reader only, where the
		 * section around it already says what is being asked.
		 */
		isLegendHidden?: boolean;
		hint?: string;
		error?: string;
		/*
		 * Where the refusal is settled, when that is on other pages.
		 */
		errorLinks?: readonly ErrorLink[];
		name: string;
		children: Snippet;
	}

	let { legend, isLegendHidden = false, hint, error, errorLinks = [], name, children }: Properties = $props();

	const errorId = $derived(`${name}-error`);
	const hintId = $derived(`${name}-hint`);
	const describedBy = $derived([hint ? hintId : undefined, error ? errorId : undefined].filter(Boolean).join(' ') || undefined);
</script>

{#snippet errorMessage()}
	{#if error}
		<p id={errorId} class="error" role="alert">{error}</p>
		{#if errorLinks.length > 0}
			<ul class="error-links">
				{#each errorLinks as link, index (index)}
					<li><Link href={link.href} label={link.label} variant="error" /></li>
				{/each}
			</ul>
		{/if}
	{/if}
{/snippet}

{#if legend === undefined}
	{@render errorMessage()}
	{@render children()}
{:else}
	<!-- aria-describedby only: aria-invalid is not supported on role="group",
	     which <fieldset> carries implicitly. The refusal reaches the reader
	     through the description and through role="alert". -->
	<fieldset aria-describedby={describedBy}>
		<legend class:visually-hidden={isLegendHidden}>{legend}</legend>
		{#if hint}
			<p id={hintId} class="hint">{hint}</p>
		{/if}
		{@render errorMessage()}
		{@render children()}
	</fieldset>
{/if}

<style>
	@layer components {
		fieldset {
			margin: 0;
			padding: 0;
			border: none;
			min-inline-size: 0;
		}

		legend {
			padding: 0;
			margin-block-end: var(--space-label);
			font-weight: var(--font-weight-medium);
			color: var(--color-on-surface);
		}

		fieldset:disabled > legend {
			opacity: var(--opacity-disabled);
		}

		.hint {
			margin: 0 0 var(--space-label);
			color: var(--color-on-surface-muted);
			font-size: var(--text-body-sm-size);
		}

		.error {
			margin: 0 0 var(--space-label);
			color: var(--color-error);
			font-size: var(--text-body-sm-size);
		}

		.error-links {
			display: grid;
			gap: var(--space-2);
			margin: 0 0 var(--space-4);
			padding: 0;
			list-style: none;
			overflow-wrap: anywhere;
		}
	}
</style>
