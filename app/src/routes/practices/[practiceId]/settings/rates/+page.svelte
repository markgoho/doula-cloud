<script lang="ts">
	/*
	 * A Practice's rate card (#966): the amount a new Contract is drafted
	 * at, per kind of Engagement, and its postpartum hours (#4282).
	 *
	 * A form (#2030), so Enter in a box saves, and GOV.UK's Recover from
	 * validation errors pattern: every box is checked before anything is
	 * sent, and every refusal is said once in the `ErrorSummary` above the
	 * <h1> and again beside its box.
	 *
	 * After a save the boxes are filled again from the server, so they show
	 * what was stored. An empty box means "no rate" --
	 * #966's valid state -- so a box emptied over a stored rate removes
	 * that rate (#2080), and a box that was empty and stays empty sends
	 * nothing.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { onSettingSaved } from '#lib/settingContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		loadRates,
		saveRate,
		removeRate,
		savePostpartumHours,
		hourlyToCents,
		hoursToMinutes,
		minutesToHours,
		type EngagementKind,
		type RatesResponse
	} from '#lib/rates.js';
	import { centsToDollars, dollarsToCents } from '#lib/money.js';
	import { loadWayBack, type WayBack } from '#lib/ratesAddress.js';
	import { isAmbientContractor } from '#lib/roles.js';
	import type { PracticeSession } from '../../+layout.js';
	import { FormSubmission, orThrownErrors, type FormError } from '#lib/formSubmission.svelte.js';
	import AmountField from '#lib/components/molecules/AmountField.svelte';
	import BackLink from '#lib/components/molecules/BackLink.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';

	const onSaved = onSettingSaved();
	const isKeptFromReader = $derived(isAmbientContractor((page.data as { session: PracticeSession }).session));

	type Box = 'birth' | 'included' | 'postpartum' | 'hourly' | 'overnight';
	type SoldBy = 'price' | 'hour';

	const FIELD_IDS: Readonly<Record<Box, string>> = {
		birth: 'rate-birth',
		included: 'rate-included-hours',
		postpartum: 'rate-postpartum',
		hourly: 'rate-hourly',
		overnight: 'rate-overnight'
	};
	const HOURS_FIELDS = {
		includedMinutes: FIELD_IDS.included,
		hourlyCents: FIELD_IDS.hourly,
		overnightHourlyCents: FIELD_IDS.overnight
	};

	const typed = $state<Record<Box, string>>({ birth: '', included: '', postpartum: '', hourly: '', overnight: '' });
	let soldBy = $state<SoldBy[]>([]);
	// Read into the boxes, not kept: what the page holds is what is typed.
	const rateCard = new PageRead();
	let wayBack = $state.raw<WayBack>();
	let savedMessage = $state('');
	const submission = new FormSubmission();
	// The card as last read, so an emptied box removes only a rate that exists.
	let stored: RatesResponse = { rates: [], postpartumHours: {} };

	const isOvernightSold = $derived(typed.overnight.trim() !== '');

	const storedRate = (kind: EngagementKind) => stored.rates.find((rate) => rate.kind === kind)?.amountCents;
	const dollarsOf = (cents: number | undefined) => (cents === undefined ? '' : centsToDollars(cents));

	function fill(card: RatesResponse) {
		stored = card;
		const { includedMinutes, hourlyCents, overnightHourlyCents } = card.postpartumHours;
		typed.birth = dollarsOf(storedRate('birth'));
		typed.postpartum = dollarsOf(storedRate('postpartum'));
		typed.included = includedMinutes === undefined ? '' : minutesToHours(includedMinutes);
		typed.hourly = dollarsOf(hourlyCents);
		typed.overnight = dollarsOf(overnightHourlyCents);
		soldBy = [
			...(typed.postpartum ? (['price'] as const) : []),
			...(typed.hourly ? (['hour'] as const) : [])
		];
	}

	onMount(() => {
		if (isKeptFromReader) return;
		void rateCard.load(async () => {
			const practiceId = page.params.practiceId!;
			const [card, back] = await Promise.all([
				loadRates(apiFetchWithSession, practiceId),
				loadWayBack(apiFetchWithSession, practiceId, page.url)
			]);
			fill(card);
			wayBack = back;
		}, "We couldn't load the rates.");
	});

	// Every box checked before anything is sent, so a refused postpartum
	// rate never leaves a birth rate half-saved behind it.
	function refusals(): FormError[] {
		const isBlank = (box: Box) => typed[box].trim() === '';
		const checks: [box: Box, isRefused: boolean, message: string][] = [
			['birth', !isBlank('birth') && dollarsToCents(typed.birth) === undefined, 'Enter a birth rate greater than $0, or leave it empty'],
			[
				'included',
				!isBlank('included') && hoursToMinutes(typed.included) === undefined,
				'Enter the postpartum hours included with a birth, to the nearest quarter of an hour'
			],
			['postpartum', soldBy.includes('price') && dollarsToCents(typed.postpartum) === undefined, 'Enter a postpartum price greater than $0'],
			[
				'hourly',
				soldBy.includes('hour') && hourlyToCents(typed.hourly) === undefined,
				isOvernightSold ? 'Enter a daytime rate of $1 or more' : 'Enter an hourly rate of $1 or more'
			],
			[
				'overnight',
				soldBy.includes('hour') && isOvernightSold && hourlyToCents(typed.overnight) === undefined,
				'Enter an overnight rate of $1 or more, or leave it empty'
			]
		];
		return checks.filter(([, isRefused]) => isRefused).map(([box, , message]) => ({ message, targetId: FIELD_IDS[box] }));
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		savedMessage = '';
		await submission.run(async () => {
			const refused = refusals();
			if (refused.length > 0) return refused;
			const practiceId = page.params.practiceId!;
			const flat: [EngagementKind, number | undefined][] = [
				['birth', dollarsToCents(typed.birth)],
				['postpartum', soldBy.includes('price') ? dollarsToCents(typed.postpartum) : undefined]
			];
			for (const [kind, amountCents] of flat) {
				if (amountCents !== undefined) {
					await saveRate(apiFetchWithSession, practiceId, kind, amountCents);
				} else if (storedRate(kind) !== undefined) {
					await removeRate(apiFetchWithSession, practiceId, kind);
				}
			}
			const isByTheHour = soldBy.includes('hour');
			await savePostpartumHours(apiFetchWithSession, practiceId, {
				includedMinutes: hoursToMinutes(typed.included),
				hourlyCents: isByTheHour ? hourlyToCents(typed.hourly) : undefined,
				overnightHourlyCents: isByTheHour ? hourlyToCents(typed.overnight) : undefined
			});
			fill(await loadRates(apiFetchWithSession, practiceId));
			onSaved();
			savedMessage = 'Rates saved';
		}, orThrownErrors(HOURS_FIELDS));
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet box(name: Box, label: string, unit: 'dollars' | 'hours' = 'dollars')}
	<AmountField
		id={FIELD_IDS[name]}
		{label}
		{unit}
		value={typed[name]}
		error={submission.errorFor(FIELD_IDS[name])}
		onInput={(value) => {
			typed[name] = value;
			savedMessage = '';
		}}
	/>
{/snippet}

{#snippet fields()}
	{#if savedMessage}
		<Notice variant="status" message={savedMessage} isFocusedOnAppear />
	{/if}
	{#if wayBack}
		<BackLink href={wayBack.href} label={wayBack.label} />
	{/if}
	<StackedForm onSubmit={save} keeps="rates">
		{@render box('birth', 'Birth rate')}
		{@render box('included', 'Postpartum hours included with a birth (optional)', 'hours')}
		<CheckboxGroup
			legend="Postpartum care on its own (optional)"
			name="rate-sold-by"
			options={[
				{ value: 'price', label: 'One price' },
				{ value: 'hour', label: 'By the hour' }
			]}
			value={soldBy}
			onChange={(value) => {
				soldBy = value;
				savedMessage = '';
			}}
		/>
		{#if soldBy.includes('price')}
			{@render box('postpartum', 'Postpartum price')}
		{/if}
		{#if soldBy.includes('hour')}
			<FieldRow>
				{@render box('hourly', isOvernightSold ? 'Daytime rate, per hour' : 'Hourly rate')}
				{@render box('overnight', 'Overnight rate, per hour (optional)')}
			</FieldRow>
		{/if}
		<FormActions>
			<Button type="submit" label="Save" loading={submission.isSubmitting} />
		</FormActions>
	</StackedForm>
{/snippet}

{#snippet keptFromReader()}
	<Notice variant="info" message="This Practice sets the rates, and doesn't show them to contractors." />
{/snippet}

{#snippet actions()}{/snippet}

<FormPage
	title="Rates"
	fieldsets={[{ content: isKeptFromReader ? keptFromReader : fields }]}
	{actions}
	errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	read={isKeptFromReader ? undefined : rateCard.frame('Loading your rates')}
/>
