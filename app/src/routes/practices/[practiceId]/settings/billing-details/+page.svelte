<script lang="ts">
	/*
	 * Where an Owner or Admin states the Practice's billing details once
	 * (#3390): the provider block a Superbill carries. Every field is
	 * optional here; a Superbill asks for the ones it needs when it is
	 * issued. The BFF is the authority on who may read and change it.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
	import { onSettingSaved } from '#lib/settingContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		loadPracticeBilling,
		savePracticeBilling,
		type PracticeBilling
	} from '#lib/practiceBilling.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { errorsFromCause, SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { hasMedicaidBilling } from '#lib/medicaidBilling.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { FormSubmission, type FormError } from '#lib/formSubmission.svelte.js';
	import type { PracticeSession } from '../../+layout.js';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';

	const onSaved = onSettingSaved();

	const session = $derived((page.data as { session: PracticeSession }).session);
	let canChange = $derived(isOwnerOrAdmin(session));
	const isBillingOn = $derived(hasMedicaidBilling(session));

	const ids = {
		billingName: 'billing-name',
		addressLine1: 'billing-address-line1',
		addressLine2: 'billing-address-line2',
		addressLocality: 'billing-address-locality',
		addressRegion: 'billing-address-region',
		addressPostalCode: 'billing-address-postal-code',
		phone: 'billing-phone',
		ein: 'billing-ein',
		npi: 'billing-npi'
	} as const;

	let billing = $state<PracticeBilling>({
		billingName: '',
		addressLine1: '',
		addressLine2: '',
		addressLocality: '',
		addressRegion: '',
		addressPostalCode: '',
		phone: '',
		ein: '',
		npi: ''
	});
	let wasSaved = $state(false);
	const billingRead = new PageRead();
	const submission = new FormSubmission();

	function mapRefusal(refusal: unknown): FormError[] {
		return Array.isArray(refusal) ? refusal : errorsFromCause(refusal, ids);
	}

	async function load() {
		await billingRead.load(async () => {
			billing = await loadPracticeBilling(apiFetchWithSession, page.params.practiceId!);
		}, SERVICE_PROBLEM);
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		wasSaved = false;
		await submission.run(async () => {
			billing = await savePracticeBilling(apiFetchWithSession, page.params.practiceId!, billing);
			wasSaved = true;
			onSaved();
		}, mapRefusal);
	}

	function edit(key: keyof PracticeBilling, value: string) {
		billing[key] = value;
		wasSaved = false;
	}

	onMount(() => {
		void load();
	});
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet readOnlyFields()}
	<Notice variant="info" message="Only a Practice Owner or Admin can see or change the billing details." />
{/snippet}

{#snippet fields()}
	<LabeledField
		id={ids.billingName}
		label="Billing name"
		hint="The name a Client's insurer sees as the provider, such as your business name or your own name."
		error={submission.errorFor(ids.billingName)}
	>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} value={billing.billingName} onInput={(v) => edit('billingName', v)} autocomplete="organization" />
		{/snippet}
	</LabeledField>
	<LabeledField id={ids.addressLine1} label="Address line 1" error={submission.errorFor(ids.addressLine1)}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} value={billing.addressLine1} onInput={(v) => edit('addressLine1', v)} autocomplete="address-line1" />
		{/snippet}
	</LabeledField>
	<LabeledField id={ids.addressLine2} label="Address line 2 (optional)" error={submission.errorFor(ids.addressLine2)}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} value={billing.addressLine2} onInput={(v) => edit('addressLine2', v)} autocomplete="address-line2" />
		{/snippet}
	</LabeledField>
	<LabeledField id={ids.addressLocality} label="Town or city" error={submission.errorFor(ids.addressLocality)}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} value={billing.addressLocality} onInput={(v) => edit('addressLocality', v)} autocomplete="address-level2" width={20} />
		{/snippet}
	</LabeledField>
	<LabeledField id={ids.addressRegion} label="State" error={submission.errorFor(ids.addressRegion)}> <!-- contact:ignore -- an editable field, not a drawn address -->
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} value={billing.addressRegion} onInput={(v) => edit('addressRegion', v)} autocomplete="address-level1" width={10} /> <!-- contact:ignore -- an editable field, not a drawn address -->
		{/snippet}
	</LabeledField>
	<LabeledField id={ids.addressPostalCode} label="ZIP code" hint={isBillingOn ? 'To bill Medicaid, enter all nine digits, like 14604-1234.' : undefined} error={submission.errorFor(ids.addressPostalCode)}> <!-- contact:ignore -- an editable field, not a drawn address -->
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} value={billing.addressPostalCode} onInput={(v) => edit('addressPostalCode', v)} autocomplete="postal-code" width={10} /> <!-- contact:ignore -- an editable field, not a drawn address -->
		{/snippet}
	</LabeledField>
	<LabeledField id={ids.phone} label="Phone" error={submission.errorFor(ids.phone)}> <!-- contact:ignore -- an editable field, not a drawn number -->
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} type="tel" value={billing.phone} onInput={(v) => edit('phone', v)} autocomplete="tel" width={20} />
		{/snippet}
	</LabeledField>
	<LabeledField
		id={ids.ein}
		label="EIN"
		hint="Your Employer Identification Number, nine digits, like 12-3456789. Enter an EIN, never a Social Security number."
		error={submission.errorFor(ids.ein)}
	>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} value={billing.ein} onInput={(v) => edit('ein', v)} inputmode="numeric" autocomplete="off" width={10} />
		{/snippet}
	</LabeledField>
	<LabeledField
		id={ids.npi}
		label="Billing NPI"
		hint="Your group's ten-digit NPI, or your own if you bill as an individual doula."
		error={submission.errorFor(ids.npi)}
	>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} value={billing.npi} onInput={(v) => edit('npi', v)} inputmode="numeric" autocomplete="off" width={10} />
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet actions()}
	{#if canChange}
		<stack-l space="var(--space-4)">
			<Button type="submit" label="Save" loading={submission.isSubmitting} />
			{#if wasSaved}
				<Notice variant="status" message="Billing details saved." />
			{/if}
		</stack-l>
	{/if}
{/snippet}

{#snippet help()}
	{#if canChange}
		<SettingHelp
			href={settingHelpHref('billing-details', session)}
			name="billing details"
			text="{isBillingOn ? 'Receipts, Superbills and insurance Claims' : 'Receipts and Superbills'} take your details from here. A Superbill is a receipt a Client sends an insurer to ask for money back. If you never deal with insurance, you can leave the NPI empty."
		/>
	{/if}
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `FormPage` stacks each fieldset's content itself, so the `<form>` here owns the submit and arranges nothing; a `StackedForm` would put a second, empty stack around one child. -->
<form onsubmit={save} novalidate {@attach keepsTyped(() => 'billing-details')}>
	<FormPage
		title="Billing details"
		fieldsets={[{ content: canChange ? fields : readOnlyFields }]}
		{actions}
		{help}
		read={billingRead.frame('Loading the billing details')}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	/>
</form>
