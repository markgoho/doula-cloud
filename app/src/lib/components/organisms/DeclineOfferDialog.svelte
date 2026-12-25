<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { DECLINE_REASON_MAX, declineReasonError } from '#lib/offer.js';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';

	interface Properties {
		open?: boolean;
		/**
		 * Left out where the reader is not told which Practice it is (ADR-0008).
		 */
		practiceName?: string;
		error?: string;
		/**
		 * Which form this is, for `keepsTyped`; left out where nothing typed is kept on the device.
		 */
		keeps?: string;
		/**
		 * `reason` is undefined when none was typed.
		 */
		onConfirm: (reason: string | undefined) => void | Promise<void>;
	}

	let { open = $bindable(false), practiceName, error, keeps, onConfirm }: Properties = $props();

	const consequence = $derived(
		practiceName ? `You can't undo this. ${practiceName} can send you a new offer later.` : "You can't undo this."
	);

	let reason = $state('');
	let reasonError = $state('');

	// A failure takes a line of the field, so the dialog still fits a 568px screen without scrolling.
	const lines = $derived(error ? 2 : 3);

	async function confirm() {
		reasonError = declineReasonError(reason);
		if (reasonError) throw new Error(reasonError);
		await onConfirm(reason.trim() || undefined);
	}
</script>

<ConfirmDialog
	bind:open
	title="Decline this offer?"
	{consequence}
	confirmLabel="Decline offer"
	cancelLabel="Keep the offer"
	error={reasonError ? undefined : error}
	onConfirm={confirm}
>
	<div {@attach keepsTyped(() => (open ? keeps : undefined))}>
		<LabeledField label="Reason (optional)" hint="Seen by Owners and Admins only" error={reasonError}>
			{#snippet children({ id, describedBy, invalid })}
				<Textarea
					{id}
					{describedBy}
					{invalid}
					rows={lines}
					maxLines={lines}
					maxLength={DECLINE_REASON_MAX}
					value={reason}
					onInput={(value) => (reason = value)}
				/>
			{/snippet}
		</LabeledField>
	</div>
</ConfirmDialog>
