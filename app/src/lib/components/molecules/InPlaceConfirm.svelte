<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import { cancelOnEscape } from '#lib/components/cancelOnEscape.js';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';

	/*
	 * An act that cannot be undone asks first, in place (#3033): the press
	 * swaps the control for this block, which says what the act does, names it
	 * on the destructive Button and offers Cancel. Nothing is sent until that
	 * Button. A dialog is for a short form of a few answers; a one-line confirm
	 * of one act is not a form and stays where it was asked (DESIGN.md, the
	 * dialog rule), the in-place counterpart of `ConfirmDialog`.
	 *
	 * The heading takes focus on appearing and the block is brought into view
	 * by the least scroll that shows its Buttons, so the page's own heading
	 * stays on screen (the confirm's Buttons below the fold, #2755). The caller
	 * returns focus to its opener on Cancel with `Button`'s `focusOnAppearing`.
	 * `error` is a refusal the caller caught from `onConfirm`; what was typed
	 * in the optional `reason` field stays while it is shown.
	 */
	interface Properties {
		heading: string;
		consequence?: string;
		confirmLabel: string;
		onConfirm: (reason: string) => void | Promise<void>;
		onCancel: () => void;
		/**
		 * Asks why, as a Doula's request to void does; the answer is handed to `onConfirm`.
		 */
		reason?: { label: string; maxLength?: number };
		/**
		 * The act asks and sends a request rather than doing the destructive thing itself.
		 */
		isRequest?: boolean;
		error?: string;
		headingLevel?: 3 | 4;
	}

	let { heading, consequence, confirmLabel, onConfirm, onCancel, reason, isRequest = false, error, headingLevel = 3 }: Properties = $props();

	let typedReason = $state('');
	let isConfirming = $state(false);

	async function handleConfirm() {
		isConfirming = true;
		try {
			await onConfirm(typedReason);
		} finally {
			isConfirming = false;
		}
	}

	function bringIntoView(element: Element) {
		element.scrollIntoView({ block: 'nearest' });
	}
</script>

<div class="confirm" {@attach bringIntoView} {@attach cancelOnEscape(() => onCancel(), { isStep: true })} {@attach keepsTyped(() => (reason ? `confirm:${confirmLabel}` : undefined))}>
	<Heading level={headingLevel} text={heading} focusOnAppearing />
	{#if consequence}
		<p class="consequence">{consequence}</p>
	{/if}
	{#if reason}
		<LabeledField label={reason.label}>
			{#snippet children({ id, describedBy, invalid })}
				<Textarea
					{id}
					{describedBy}
					{invalid}
					value={typedReason}
					maxLength={reason.maxLength}
					onInput={(value) => (typedReason = value)}
				/>
			{/snippet}
		</LabeledField>
	{/if}
	{#if error}
		<p role="alert">{error}</p>
	{/if}
	<cluster-l space="var(--space-related)">
		<Button label={confirmLabel} variant={isRequest ? 'primary' : 'destructive'} onClick={handleConfirm} loading={isConfirming} />
		<Button label="Cancel" variant="text" onClick={onCancel} />
	</cluster-l>
</div>

<style>
	@layer components {
		.confirm {
			display: grid;
			gap: var(--space-2);
			justify-items: start;
			inline-size: 100%;
			max-inline-size: var(--measure);
		}

		.confirm p {
			margin: 0;
		}

		.consequence {
			max-inline-size: var(--measure);
		}
	}
</style>
