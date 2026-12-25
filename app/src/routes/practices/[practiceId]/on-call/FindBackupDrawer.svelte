<script lang="ts">
	import { untrack } from 'svelte';
	import { dollarsToCents } from '#lib/money.js';
	import type { Fetcher } from '#lib/fetcher.js';
	import { sendBackupOffers, type BackupBirth } from '#lib/findBackup.js';
	import { spanWords } from '#lib/onCallBar.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import MoneyInput from '#lib/components/atoms/MoneyInput.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';

	/*
	 * A backup for the one Doula's days away: an Offer to an address, one for
	 * each birth the days touch, sent one after another. When one is refused
	 * the others still go, and the drawer says which were sent and which were
	 * not; what was sent is not sent again.
	 */
	interface Properties {
		open?: boolean;
		practiceId: string;
		start: string;
		end: string;
		births: readonly BackupBirth[];
		fetcher: Fetcher;
		onDone?: () => void | Promise<void>;
	}

	let { open = $bindable(false), practiceId, start, end, births, fetcher, onDone }: Properties = $props();

	let email = $state('');
	let fee = $state('');
	let area = $state('');
	let chosen = $state<string[]>([]);
	let emailError = $state('');
	let feeError = $state('');
	let areaError = $state('');
	let birthsError = $state('');
	let isSending = $state(false);
	let sent = $state<string[]>([]);
	let refusals = $state<{ clientName: string; message: string }[]>([]);

	const unsent = $derived(births.filter((birth) => !sent.includes(birth.engagementId)));
	const options = $derived(unsent.map((birth) => ({ value: birth.engagementId, label: `${birth.clientName}, due ${spanWords(birth.dueDate, birth.dueDate)}` })));
	const picked = $derived(chosen.filter((id) => unsent.some((birth) => birth.engagementId === id)));
	const sentNames = $derived(births.filter((birth) => sent.includes(birth.engagementId)).map((birth) => birth.clientName));

	$effect(() => {
		if (!open) return;
		untrack(() => {
			chosen = births.map((birth) => birth.engagementId);
			sent = [];
			refusals = [];
			emailError = feeError = areaError = birthsError = '';
		});
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const feeCents = dollarsToCents(fee);
		emailError = /^\S+@\S+\.\S+$/.test(email.trim()) ? '' : 'Enter an email address';
		feeError = feeCents === undefined ? (fee.trim() === '' ? 'Enter a fee' : 'Enter a fee greater than zero') : '';
		birthsError = picked.length === 0 ? 'Choose a birth' : '';
		areaError = area.trim() === '' ? 'Enter an area' : '';
		if (emailError || feeError || areaError || birthsError) return;
		isSending = true;
		try {
			const outcome = await sendBackupOffers(
				fetcher,
				practiceId,
				unsent.filter((birth) => picked.includes(birth.engagementId)),
				email.trim(),
				{ feeCents: feeCents!, area: area.trim() }
			);
			sent = [...sent, ...outcome.sent];
			refusals = outcome.refused;
			if (outcome.refused.length === 0) {
				open = false;
				await onDone?.();
			}
		} finally {
			isSending = false;
		}
	}
</script>

<Drawer bind:open heading="Find a backup" description={spanWords(start, end)} initialFocus="first-field">
	<StackedForm onSubmit={submit} keeps={open ? 'find-backup' : undefined}>
		<LabeledField label="Email address" error={emailError}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="email" autocomplete="off" value={email} onInput={(value) => (email = value)} />
			{/snippet}
		</LabeledField>
		<CheckboxGroup legend="Births" {options} value={picked} onChange={(value) => (chosen = value)} error={birthsError || undefined} />
		<!-- jscpd:ignore-start -- the fee and Area fields AvailableDoulasDrawer draws for one Offer: two fields in two drawers that differ in their label and their action, and a shared component for them is the heavier choice (ADR-0018) -->
		<LabeledField label="Fee for each birth" error={feeError} width={10}>
			{#snippet children({ id, describedBy, invalid, width })}
				<MoneyInput {id} {describedBy} {invalid} {width} value={fee} onInput={(value) => (fee = value)} />
			{/snippet}
		</LabeledField>
		<LabeledField label="Area" error={areaError} hint="Shown before accepting: first initial, area, due date, fee">
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} value={area} onInput={(value) => (area = value)} />
			{/snippet}
		</LabeledField>
		<!-- jscpd:ignore-end -->
		{#if refusals.length > 0}
			<Notice
				variant="error"
				message={`${sentNames.length > 0 ? `Sent for ${sentNames.join(', ')}. ` : 'None were sent. '}Not sent for ${refusals.map((refusal) => `${refusal.clientName} (${refusal.message})`).join('; ')}.`}
			/>
		{/if}
		<FormActions>
			<Button label={refusals.length > 0 ? 'Send the rest' : 'Send Offer'} type="submit" loading={isSending} />
		</FormActions>
	</StackedForm>
</Drawer>
