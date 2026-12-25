<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
	import { onSavedInPanel } from '#lib/panelContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		chargeCode,
		chargeUnit,
		claimChargesValue,
		loadClaimCharges,
		saveClaimCharges,
		type ClaimCharge,
		type ClaimCharges
	} from '#lib/claimCharges.js';
	import { centsToDollars, dollarsToCents } from '#lib/rates.js';
	import { errorsFromCause, isFormErrors } from '#lib/formErrors.js';
	import { FormSubmission, type FormError } from '#lib/formSubmission.svelte.js';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RuleSources from '#lib/components/molecules/RuleSources.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import type { PracticeSession } from '../../+layout.js';

	const MAX_CENTS = 9_999_999;

	const session = $derived((page.data as { session: PracticeSession }).session);
	const onSaved = onSavedInPanel();
	const read = new PageRead();
	const submission = new FormSubmission();
	let rows = $state<{ charge: ClaimCharge; dollars: string }[]>([]);
	let rules = $state.raw<ClaimCharges['rules']>([]);
	let savedMessage = $state('');

	const fieldId = (index: number) => `claim-charge-${index}`;

	function fill(charges: readonly ClaimCharge[]) {
		rows = charges.map((charge) => ({
			charge,
			dollars: charge.amountCents === undefined ? '' : centsToDollars(charge.amountCents)
		}));
	}

	onMount(() =>
		read.load(async () => {
			const card = await loadClaimCharges(apiFetchWithSession, page.params.practiceId!);
			rules = card.rules;
			fill(card.charges);
		}, 'We could not load your claim charges.')
	);

	function isRefused(dollars: string): boolean {
		if (dollars.trim() === '') return false;
		const cents = dollarsToCents(dollars) ?? 0;
		return cents < 1 || cents > MAX_CENTS;
	}

	function refusals(): FormError[] {
		return rows.flatMap(({ charge, dollars }, index) =>
			isRefused(dollars)
				? [
						{
							message: `Enter a ${chargeCode(charge)} charge from $0.01 to $99,999.99, or leave it empty`,
							targetId: fieldId(index)
						}
					]
				: []
		);
	}

	function mapRefusal(refusal: unknown): FormError[] {
		if (isFormErrors(refusal)) return refusal;
		return errorsFromCause(refusal, Object.fromEntries(rows.map((_, index) => [`charges[${index}].amountCents`, fieldId(index)])));
	}

	// jscpd:ignore-start -- the submit the Rates screen opens the same way, over its own fields and routes
	async function save(event: SubmitEvent) {
		event.preventDefault();
		savedMessage = '';
		await submission.run(async () => {
			const refused = refusals();
			if (refused.length > 0) return refused;
			// jscpd:ignore-end
			const { charges: saved } = await saveClaimCharges(
				apiFetchWithSession,
				page.params.practiceId!,
				rows.map(({ charge, dollars }) => ({ ...charge, amountCents: dollarsToCents(dollars) }))
			);
			fill(saved);
			onSaved();
			savedMessage = `Claim charges saved. ${claimChargesValue(saved)}.`;
		}, mapRefusal);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet fields()}
	{#if savedMessage}
		<Notice variant="status" message={savedMessage} isFocusedOnAppear />
	{/if}
	<StackedForm onSubmit={save} keeps="claim-charges">
		{#each rows as row, index (fieldId(index))}
			<LabeledField
				id={fieldId(index)}
				label="Charge {chargeUnit(row.charge)}, {chargeCode(row.charge)}"
				hint="In dollars. Your usual charge for this service, whoever pays."
				error={submission.errorFor(fieldId(index))}
				width={10}
			>
				{#snippet children({ id, describedBy, invalid, width })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						{width}
						prefix="$"
						type="number"
						step={0.01}
						min={0.01}
						inputmode="decimal"
						value={row.dollars}
						onInput={(value) => {
							row.dollars = value;
							savedMessage = '';
						}}
					/>
				{/snippet}
			</LabeledField>
		{/each}
		<!-- jscpd:ignore-start -- the Save row and the frame every settings form closes with -->
		<cluster-l space="var(--space-3)" align="center">
			<Button type="submit" label="Save" loading={submission.isSubmitting} />
		</cluster-l>
	</StackedForm>
	<RuleSources summary="Rule and source for a charge" {rules} />
{/snippet}

{#snippet actions()}{/snippet}

<!-- jscpd:ignore-end -->
{#snippet help()}
	<SettingHelp
		href={settingHelpHref('claim-charges', session)}
		name="claim charges"
		text="This is what you ask an insurer to pay for each service, and the insurer may pay less. It's separate from your Rates, which are what a Client pays you. If you don't bill insurance, skip this."
	/>
{/snippet}

<FormPage
	title="Claim charges"
	fieldsets={[{ content: fields }]}
	{actions}
	{help}
	errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	read={read.frame('Loading your claim charges')}
/>
