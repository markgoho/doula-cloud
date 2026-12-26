<script lang="ts">
	/*
	 * How long after a birth this Practice's care usually runs (ADR-0090), for
	 * each kind of care. Saving moves the "Care until" of every Client with no
	 * length of their own.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { onSettingSaved } from '#lib/settingContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { loadCareLength, saveCareLength, typedWeeks, BIRTH_WEEKS_RANGE, POSTPARTUM_WEEKS_RANGE, type CareLength } from '#lib/careLength.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import type { PracticeSession } from '../../+layout.js';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LastChanged from '#lib/components/molecules/LastChanged.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';

	// jscpd:ignore-start -- the facts every settings screen reads of its route and session
	const onSaved = onSettingSaved();

	const practiceId = $derived(page.params.practiceId!);
	const session = $derived((page.data as { session: PracticeSession }).session);
	const canChange = $derived(isOwnerOrAdmin(session));
	const activityPath = $derived(resolve('/practices/[practiceId]/activity', { practiceId }));
	// jscpd:ignore-end

	const birthId = 'care-length-birth';
	const postpartumId = 'care-length-postpartum';

	let birth = $state('');
	let postpartum = $state('');
	let isSaved = $state(false);
	const settingRead = new PageRead<CareLength>();
	const submission = new FormSubmission();

	function apply(setting: CareLength) {
		birth = String(setting.birthWeeks);
		postpartum = String(setting.postpartumWeeks);
	}

	async function load() {
		await settingRead.load(async () => {
			const setting = await loadCareLength(apiFetchWithSession, practiceId);
			apply(setting);
			return setting;
		}, SERVICE_PROBLEM);
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		isSaved = false;
		await submission.run(async () => {
			const birthWeeks = typedWeeks(birth);
			const postpartumWeeks = typedWeeks(postpartum);
			if (birthWeeks === undefined || postpartumWeeks === undefined) {
				return [
					...(birthWeeks === undefined ? [{ message: BIRTH_WEEKS_RANGE, targetId: birthId }] : []),
					...(postpartumWeeks === undefined ? [{ message: POSTPARTUM_WEEKS_RANGE, targetId: postpartumId }] : [])
				];
			}
			const saved = await saveCareLength(apiFetchWithSession, practiceId, { birthWeeks, postpartumWeeks });
			apply(saved);
			settingRead.set(saved);
			isSaved = true;
			onSaved();
		}, orThrownErrors({ birthWeeks: birthId, postpartumWeeks: postpartumId }));
	}

	onMount(() => {
		if (canChange) void load();
	});
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet readOnlyFields()}
	<Notice variant="info" message="Only a Practice Owner or Admin can see or change the length of care." />
{/snippet}

{#snippet weeksField(id: string, label: string, weeks: string, onInput: (value: string) => void)}
	<LabeledField {id} {label} hint="After the birth" error={submission.errorFor(id)} width={2}>
		{#snippet children({ id: controlId, describedBy, invalid, width })}
			<TextInput
				id={controlId}
				{describedBy}
				{invalid}
				{width}
				suffix="weeks"
				type="text"
				inputmode="numeric"
				value={weeks}
				onInput={(value) => {
					onInput(value);
					isSaved = false;
				}}
			/>
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet fields()}
	{@render weeksField(birthId, 'Birth care', birth, (value) => (birth = value))}
	{@render weeksField(postpartumId, 'Postpartum care', postpartum, (value) => (postpartum = value))}
{/snippet}

<!-- jscpd:ignore-start -- the last change and Save, as each settings screen draws them -->
{#snippet intro()}
	{@const lastChanged = settingRead.value?.lastChanged}
	{#if lastChanged}
		<LastChanged by={lastChanged.by} at={lastChanged.at} timeZone={practiceTimeZone()} href={activityPath} />
	{/if}
{/snippet}

{#snippet actions()}
	{#if canChange}
		<stack-l space="var(--space-4)">
			<Button type="submit" label="Save" loading={submission.isSubmitting} />
			{#if isSaved}
				<Notice variant="status" message="Length of care saved." />
			{/if}
		</stack-l>
	{/if}
{/snippet}

<!-- jscpd:ignore-end -->

<!-- stacked-form:ignore: #1108 -- this form wraps a Template, which stacks its own fieldsets. -->
<form onsubmit={save} novalidate {@attach keepsTyped(() => 'care-length')}>
	<FormPage
		title="Length of care"
		intro={settingRead.value?.lastChanged ? intro : undefined}
		fieldsets={[{ content: canChange ? fields : readOnlyFields }]}
		{actions}
		read={canChange ? settingRead.frame('Loading the length of care') : undefined}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	/>
</form>
