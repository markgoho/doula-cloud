<script lang="ts">
	/*
	 * A Practice's rate card (#966): the amount a new Contract is drafted
	 * at, per kind of Engagement.
	 *
	 * A form (#2030), so Enter in a box saves, and GOV.UK's Recover from
	 * validation errors pattern: both boxes are checked before anything is
	 * sent, and every refusal is said once in the `ErrorSummary` above the
	 * <h1> and again beside its box.
	 *
	 * A save says what was saved in a status `Notice`, read back from the
	 * server rather than from the boxes. An empty box means "no rate" --
	 * #966's valid state -- so a box emptied over a stored rate removes
	 * that rate (#2080), and a box that was empty and stays empty sends
	 * nothing. The Notice uses the Settings index's own words
	 * (`ratesValue`), so the two never describe one rate card two ways.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { onSavedInPanel } from '#lib/panelContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		loadRates,
		saveRate,
		removeRate,
		dollarsToCents,
		centsToDollars,
		type EngagementKind,
		type Rate
	} from '#lib/rates.js';
	import { loadWayBack, type WayBack } from '#lib/ratesAddress.js';
	import { ratesValue } from '#lib/settingsSummary.js';
	import { FormSubmission, orThrownMessage, type FormError } from '#lib/formSubmission.svelte.js';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';

	const onSaved = onSavedInPanel();

	const FIELD_IDS: Readonly<Record<EngagementKind, string>> = {
		birth: 'rate-birth',
		postpartum: 'rate-postpartum'
	};
	const KIND_WORDS: Readonly<Record<EngagementKind, string>> = { birth: 'birth', postpartum: 'postpartum' };

	const dollars = $state<Record<EngagementKind, string>>({ birth: '', postpartum: '' });
	// Read into the boxes, not kept: what the page holds is what is typed.
	const rateCard = new PageRead();
	let wayBack = $state.raw<WayBack>();
	let savedMessage = $state('');
	const submission = new FormSubmission();
	// Each kind's stored rate, as last read -- so an emptied box
	// removes only a rate that exists.
	const stored: Partial<Record<EngagementKind, number>> = {};

	function fill(rates: readonly Rate[]) {
		for (const rate of rates) {
			dollars[rate.kind] = rate.amountCents === undefined ? '' : centsToDollars(rate.amountCents);
			stored[rate.kind] = rate.amountCents;
		}
	}

	onMount(() =>
		rateCard.load(async () => {
			const practiceId = page.params.practiceId!;
			const [{ rates }, back] = await Promise.all([
				loadRates(apiFetchWithSession, practiceId),
				loadWayBack(apiFetchWithSession, practiceId, page.url)
			]);
			fill(rates);
			wayBack = back;
		}, 'Failed to load rates')
	);

	// Every box checked before anything is sent, so a refused postpartum
	// rate never leaves a birth rate half-saved behind it.
	function refusals(): FormError[] {
		return (Object.keys(FIELD_IDS) as EngagementKind[])
			.filter((kind) => dollars[kind].trim() !== '' && dollarsToCents(dollars[kind]) === undefined)
			.map((kind) => ({
				message: `Enter a ${KIND_WORDS[kind]} rate greater than $0, or leave it empty`,
				targetId: FIELD_IDS[kind]
			}));
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		savedMessage = '';
		await submission.run(async () => {
			const refused = refusals();
			if (refused.length > 0) return refused;
			for (const kind of Object.keys(FIELD_IDS) as EngagementKind[]) {
				const amountCents = dollarsToCents(dollars[kind]);
				if (amountCents !== undefined) {
					await saveRate(apiFetchWithSession, page.params.practiceId!, kind, amountCents);
				} else if (stored[kind] !== undefined) {
					await removeRate(apiFetchWithSession, page.params.practiceId!, kind);
				}
			}
			const { rates } = await loadRates(apiFetchWithSession, page.params.practiceId!);
			fill(rates);
			onSaved();
			savedMessage = `Rates saved. ${ratesValue(rates)}.`;
		}, orThrownMessage);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet rateField(kind: EngagementKind, label: string, hint: string)}
	<!--
		A rate to the cent ("2500.00") is seven characters: GOV.UK's
		10-character step after a "$" prefix (#1216). The prefix is
		aria-hidden, as GOV.UK's is, so the hint says "in dollars" for a
		screen reader.
	-->
	<LabeledField id={FIELD_IDS[kind]} {label} {hint} error={submission.errorFor(FIELD_IDS[kind])} width={10}>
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
				value={dollars[kind]}
				onInput={(value) => {
					dollars[kind] = value;
					savedMessage = '';
				}}
			/>
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet fields()}
	{#if savedMessage}
		<Notice variant="status" message={savedMessage} isFocusedOnAppear />
	{/if}
	{#if wayBack}
		<BackLink href={wayBack.href} label={wayBack.label} />
	{/if}
	<StackedForm onSubmit={save}>
		{@render rateField(
			'birth',
			'Birth rate',
			'In dollars. A new birth Contract is drafted at this amount. Leave it empty until you have a rate.'
		)}
		{@render rateField(
			'postpartum',
			'Postpartum rate',
			'In dollars. A new postpartum Contract is drafted at this amount. Leave it empty if you do not offer postpartum care.'
		)}
		<cluster-l space="var(--space-3)" align="center">
			<Button type="submit" label="Save" loading={submission.isSubmitting} />
		</cluster-l>
	</StackedForm>
{/snippet}

{#snippet actions()}{/snippet}

<FormPage
	title="Rates"
	fieldsets={[{ content: fields }]}
	{actions}
	errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	read={rateCard.frame('Loading your rates')}
/>
