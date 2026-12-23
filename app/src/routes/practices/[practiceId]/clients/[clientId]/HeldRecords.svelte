<script lang="ts">
	import type { ErasureHold } from '#lib/clientErasure.js';
	import { formatCalendarDay } from '#lib/dates.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';

	interface Properties {
		hold: ErasureHold;
		name: string;
		error: string;
		onFinish: () => Promise<void>;
	}

	let { hold, name, error, onFinish }: Properties = $props();

	let isConfirmOpen = $state(false);

	const facts: RecordFact[] = $derived([
		{ label: 'Kept', value: 'Name, date of birth, address, member ID' },
		{ label: 'Why', value: 'Medicaid claim' },
		hold.until
			? { label: 'Kept until', value: formatCalendarDay(hold.until), datetime: hold.until }
			: { label: 'Kept until', value: 'No date yet', more: 'Claim not paid' }
	]);
</script>

<RecordFacts {facts} />
{#if error}
	<Notice variant="error" message={error} />
{/if}
{#if hold.canFinish}
	<div><Button label="Finish deleting {name}'s records" variant="secondary" onClick={() => (isConfirmOpen = true)} /></div>
	<ConfirmDialog
		bind:open={isConfirmOpen}
		title="Finish deleting {name}'s records"
		consequence="This permanently deletes the name, date of birth, address and member ID kept for {name}'s Medicaid claim. This cannot be undone."
		confirmLabel="Finish deleting"
		{error}
		onConfirm={onFinish}
	/>
{/if}
