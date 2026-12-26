<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { onMount } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { PRACTICE_SESSION_DEPENDENCY } from '#lib/practiceSession.js';
	import { page } from '#lib/appState.svelte.js';
	import { onSettingSaved } from '#lib/settingContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { loadPracticeTimezone, savePracticeTimezone } from '#lib/practiceTimezone.js';
	import { TIMEZONE_HINT, TIMEZONE_NEEDED, timezoneOptions } from '#lib/timezones.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import type { PracticeSession } from '../../+layout.js';
	import TimezoneField from '#lib/components/molecules/TimezoneField.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import WarningText from '#lib/components/atoms/WarningText.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { errorsFromCause, SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { FormSubmission, type FormError } from '#lib/formSubmission.svelte.js';

	const onSaved = onSettingSaved();

	const timezoneId = 'practice-timezone';

	/* Every Staff can read the zone -- #1280 widened the GET so
	   `InvoiceSection` could -- but only an Owner or Admin can state it
	   (#1441). Anyone else is shown the zone as a fact, never a Save
	   button that exists only to be refused. */
	const session = $derived((page.data as { session: PracticeSession }).session);
	let canChangeTimezone = $derived(isOwnerOrAdmin(session));

	// docs/api-design.md section 7's Details is keyed by the DTO's own
	// JSON field name -- PUT /api/practices/{practiceId}/timezone's body
	// has exactly one -- so a refusal the BFF wrote for this field lands
	// on this control and in the summary's link to it.
	const timezoneFieldIds = { timezone: timezoneId };

	let timezone = $state('');
	// The zone as the BFF saved it, not as the question reads now: a choice
	// made after the save has not been saved.
	let savedLabel = $state<string>();
	/* Until the read answers, the zone is unknown: an empty question or an
	   empty read-only row would say "no zone" when the truth is "not yet".
	   A read that failed is not an answer either, so it is drawn as the
	   page's failure, never as the form with an empty zone. */
	const zoneRead = new PageRead();
	const submission = new FormSubmission();

	/* The label a person would say, from the same list the question offers,
	   so the read-only zone and the editable one read alike. */
	let timezoneLabel = $derived(
		timezoneOptions(timezone).find((zone) => zone.value === timezone)?.label ?? timezone
	);

	/* The screen's own refusal is already the list `ErrorSummary` wants,
	   so it passes straight through; anything thrown is a refusal the BFF
	   wrote, read for the field it named. Same split the signup page's
	   `mapSignupRefusal` makes. */
	function mapRefusal(refusal: unknown): FormError[] {
		return Array.isArray(refusal) ? refusal : errorsFromCause(refusal, timezoneFieldIds);
	}

	async function load() {
		await zoneRead.load(async () => {
			const current = await loadPracticeTimezone(apiFetchWithSession, page.params.practiceId!);
			timezone = current.timezone;
		}, SERVICE_PROBLEM);
	}

	async function save() {
		savedLabel = undefined;
		await submission.run(async () => {
			if (timezone === '') {
				return [{ message: TIMEZONE_NEEDED, targetId: timezoneId }];
			}
			const saved = await savePracticeTimezone(
				apiFetchWithSession,
				page.params.practiceId!,
				timezone
			);
			timezone = saved.timezone;
			savedLabel = timezoneLabel;
			onSaved();
			if (saved.timezone !== session.timezone) await invalidate(PRACTICE_SESSION_DEPENDENCY);
		}, mapRefusal);
	}

	onMount(() => {
		void load();
	});
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet readOnlyFields()}
	<SummaryList rows={[{ label: 'Timezone', value: timezoneLabel }]} />
	<Text text={TIMEZONE_HINT} />
	<!-- The payments screen's shape for a fact she can see but not change
	     (#267): a plain sentence naming who holds it, not the BFF's 403. -->
	<Notice variant="info" message="Only a Practice Owner or Admin can change the timezone." />
{/snippet}

{#snippet fields()}
	<TimezoneField
		id={timezoneId}
		bind:value={timezone}
		error={submission.errorFor(timezoneId)}
		hint={TIMEZONE_HINT}
		isLabelHidden
	/>
	<!--
		GOV.UK's rule for a consequence a person can still act on: it is
		stated before the press, not reported after it. Changing the zone
		is retroactive by construction -- GLOSSARY.md's Visit entry derives
		a Visit's type on every read, so nothing is stored to migrate and
		every Visit already recorded is re-judged against the new day the
		moment this is saved. No instant moves; what moves is which
		calendar day an evening Visit belongs to.
	-->
	<WarningText
		message="This also changes the day of Visits you've already recorded. A late evening Visit can move from birth to postpartum."
	/>
{/snippet}

<!--
	#2291, after #2194: the save names the zone saved and what it changes,
	under Save so the person who pressed it sees it without scrolling at
	320px. A polite status in place, never focused: Save is still there.
-->
{#snippet actions()}
	{#if canChangeTimezone}
		<stack-l space="var(--space-4)">
			<Button label="Save" loading={submission.isSubmitting} onClick={save} />
			{#if savedLabel}
				<Notice
					variant="status"
					message="Timezone saved. Visits now fall on the day it is in {savedLabel}, including Visits already recorded."
				/>
			{/if}
		</stack-l>
	{/if}
{/snippet}

<div {@attach keepsTyped(() => 'timezone')}>
	<FormPage
		title="Timezone"
		fieldsets={[{ content: canChangeTimezone ? fields : readOnlyFields }]}
		{actions}
		read={zoneRead.frame('Loading the timezone')}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	/>
</div>
