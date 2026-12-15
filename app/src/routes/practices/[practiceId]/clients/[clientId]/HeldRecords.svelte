<script lang="ts">
	import type { ErasureHold } from '#lib/clientErasure.js';
	import { formatCalendarDay } from '#lib/dates.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';

	interface Properties {
		hold: ErasureHold;
		name: string;
		error: string;
		onFinish: () => Promise<void>;
	}

	let { hold, name, error, onFinish }: Properties = $props();

	let isConfirmOpen = $state(false);

	const keptUntil = $derived(
		hold.until
			? `${name}'s name, date of birth, address and member ID are kept until ${formatCalendarDay(hold.until)}, because a Medicaid claim was sent for ${name}'s care.`
			: `${name}'s name, date of birth, address and member ID are kept because a Medicaid claim was sent for ${name}'s care. The time counts from the day the claim is paid.`
	);
</script>

<Text text={keptUntil} />
<Text text="Nothing deletes them on its own. After that date you can finish deleting them." />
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
