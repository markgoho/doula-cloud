<script lang="ts">
	/*
	 * The number this Practice's Clients call for anything urgent, and the
	 * Practice's own line on when (#3933). No number is offered: no default,
	 * no placeholder, and autofill is off, since what a browser would offer
	 * is the signed-in person's own.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { settingHelpHref } from '#lib/helpPage.js';
	import { onSettingSaved } from '#lib/settingContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatPhoneNumber } from '#lib/contactDetails.js';

	import { practiceTimeZone } from '#lib/practiceZone.js';
	import { loadUrgentCalls, saveUrgentCalls, type UrgentCalls } from '#lib/urgentCalls.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { errorsFromCause, SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import type { PracticeSession } from '../../+layout.js';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LastChanged from '#lib/components/molecules/LastChanged.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';

	const onSaved = onSettingSaved();

	const practiceId = $derived(page.params.practiceId!);
	const session = $derived((page.data as { session: PracticeSession }).session);
	const canChange = $derived(isOwnerOrAdmin(session));
	const activityPath = $derived(resolve('/practices/[practiceId]/activity', { practiceId }));

	const phoneId = 'urgent-calls-phone';
	const lineId = 'urgent-calls-line';

	let phone = $state('');
	let line = $state('');
	let savedMessage = $state('');
	const settingRead = new PageRead<UrgentCalls>();
	const submission = new FormSubmission();

	function apply(setting: UrgentCalls) {
		phone = formatPhoneNumber(setting.phone);
		line = setting.line;
	}

	async function load() {
		await settingRead.load(async () => {
			const setting = await loadUrgentCalls(apiFetchWithSession, practiceId);
			apply(setting);
			return setting;
		}, SERVICE_PROBLEM);
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		savedMessage = '';
		await submission.run(async () => {
			const saved = await saveUrgentCalls(apiFetchWithSession, practiceId, { phone, line });
			apply(saved);
			settingRead.set(saved);
			savedMessage = saved.phone === '' ? 'Number removed.' : 'Number saved.'; // contact:ignore -- tests for a number, draws none
			onSaved();
		}, (cause) => errorsFromCause(cause, { phone: phoneId, line: lineId }));
	}

	onMount(() => {
		if (canChange) void load();
	});
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet readOnlyFields()}
	<Notice variant="info" message="Only a Practice Owner or Admin can see or change the number for urgent calls." />
{/snippet}

{#snippet fields()}
	<LabeledField
		id={phoneId}
		label="Phone number for urgent calls"
		hint="Clients will see this number."
		error={submission.errorFor(phoneId)}
	>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				type="tel"
				value={phone}
				onInput={(value) => {
					phone = value;
					savedMessage = '';
				}}
				autocomplete="off"
				width={20}
			/>
		{/snippet}
	</LabeledField>
	<LabeledField
		id={lineId}
		label="When to call it"
		hint="Up to 80 characters. We hide this line after a loss."
		error={submission.errorFor(lineId)}
	>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				value={line}
				onInput={(value) => {
					line = value;
					savedMessage = '';
				}}
				autocomplete="off"
			/>
		{/snippet}
	</LabeledField>
{/snippet}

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
			{#if savedMessage}
				<Notice variant="status" message={savedMessage} />
			{/if}
		</stack-l>
	{/if}
{/snippet}

{#snippet help()}
	{#if canChange}
		<SettingHelp
			href={settingHelpHref('urgent-calls', session)}
			name="urgent calls"
			text="Clients see this number in their portal, on their home page and beside their Messages. It's the number to call when a message can't wait. Leave it empty and no number is shown."
		/>
	{/if}
{/snippet}

<!-- stacked-form:ignore: #1108 -- this form wraps a Template, which stacks its own fieldsets. -->
<form onsubmit={save} novalidate {@attach keepsTyped(() => 'urgent-calls')}>
	<FormPage
		title="Urgent calls"
		intro={settingRead.value?.lastChanged ? intro : undefined}
		fieldsets={[{ content: canChange ? fields : readOnlyFields }]}
		{actions}
		{help}
		read={canChange ? settingRead.frame('Loading the number for urgent calls') : undefined}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	/>
</form>
