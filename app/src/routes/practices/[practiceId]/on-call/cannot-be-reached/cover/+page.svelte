<script lang="ts">
	/*
	 * Step 3 of recording a time a Doula cannot be reached (#2934): who is
	 * covering each birth the time meets. Only a Doula on the same birth can
	 * cover it, so the options are asked of the BFF after the time is known,
	 * and nothing is chosen when a birth's question opens. A birth that
	 * already holds a gap of hers over the time takes only the rest of it, or is
	 * left as it is, and says which.
	 */
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { untrack } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { cannotBeReachedDraft as draft } from '#lib/cannotBeReachedDraft.svelte.js';
	import {
		NOBODY_YET,
		ALL_ADDED,
		NOTHING_TO_ADD,
		birthLegend,
		coverFor,
		coverHint,
		coverRequired,
		isAsked,
		isWritable,
		nobodyElse,
		notOnCallThen,
		previewGaps,
		BIRTHS_CHANGED,
		type GapPreview
	} from '#lib/cannotBeReached.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ErrorSummary, { type FormError } from '#lib/components/molecules/ErrorSummary.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import QuestionPage from '#lib/components/templates/QuestionPage.svelte';
	import { errorsFromCause } from '#lib/formErrors.js';
	import { instantFromWall } from '#lib/zonedTime.js';
	import { JOURNEY_NAME, Journey } from '../journey.svelte.js';

	const journey = new Journey();
	const now = new Date();
	const hasChanged = untrack(() => page.url.searchParams.has('changed'));

	let preview = $state.raw<GapPreview>();
	let failure = $state('');
	let errors = $state<FormError[]>([]);

	const timeZone = $derived(journey.session.timezone);
	const births = $derived(preview?.births ?? []);
	const writable = $derived(births.filter(isWritable));
	const recorded = $derived(births.filter((birth) => birth.existingGaps.length > 0));
	const isNothingToAdd = $derived(preview !== undefined && writable.length === 0);
	const nameId = (engagementId: string) => `cover-${engagementId}`;

	$effect(() => {
		const { startsAt, endsAt } = draft.answers;
		if (!journey.staffId) void goto(journey.href('doula'), { replaceState: true });
		else if (!startsAt || !endsAt) void goto(journey.href('when'), { replaceState: true });
	});

	async function read() {
		failure = '';
		preview = undefined;
		const startsAt = instantFromWall(draft.answers.startsAt, timeZone);
		const endsAt = instantFromWall(draft.answers.endsAt, timeZone);
		if (!journey.staffId || Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) return;
		try {
			preview = await previewGaps(apiFetchWithSession, journey.practiceId, journey.staffId, startsAt, endsAt);
			draft.keepCover(preview.births.filter(isAsked).map((birth) => birth.engagementId));
			const writableNow = preview.births.filter(isWritable);
			const isSkipped = writableNow.length > 0 && writableNow.every((birth) => !isAsked(birth)) && !hasChanged;
			draft.update({ skipsCover: isSkipped });
			if (isSkipped) void goto(journey.href('check'), { replaceState: true });
		} catch (error) {
			failure = errorsFromCause(error)[0].message;
		}
	}
	void read();

	function next(event: SubmitEvent) {
		event.preventDefault();
		const missing = writable.filter((birth) => coverFor(birth, draft.answers.cover) === undefined);
		errors = missing.map((birth) => ({
			message: coverRequired(birth.clientName),
			targetId: radioFieldId(nameId(birth.engagementId), birth.coverOptions[0]?.staffId ?? NOBODY_YET)
		}));
		if (errors.length === 0) void goto(journey.nextAfter('cover'));
	}

	const errorOf = (engagementId: string) => errors.find((entry) => entry.targetId?.startsWith(nameId(engagementId)))?.message;
	const engagementHref = (engagementId: string) =>
		`${resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId: journey.practiceId, engagementId })}#on-call`;
</script>

{#snippet errorSummary()}
	<ErrorSummary {errors} />
{/snippet}

<!-- typed-work:ignore: `cannotBeReachedDraft` keeps every step. -->
<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `QuestionPage` renders the controls and the actions as two separate regions of one column and stacks each itself, so the `<form>` here exists to put the submit button inside the form that owns the inputs, not to arrange anything. -->
<form onsubmit={next} novalidate>
	<QuestionPage
		journey={JOURNEY_NAME}
		steps={journey.steps('cover')}
		backHref={journey.backFrom('cover')}
		question={{ as: 'legend', text: isNothingToAdd ? NOTHING_TO_ADD : 'Who is covering?' }}
		hint={isNothingToAdd ? undefined : coverHint(journey.isTold)}
		errorSummary={errors.length > 0 ? errorSummary : undefined}
	>
		{#snippet content()}
			{#if hasChanged}
				<Notice variant="info" message={BIRTHS_CHANGED} />
			{/if}
			{#if failure}
				<ReadFailure message={failure} onRetry={read} />
			{:else if !preview}
				<Skeleton variant="row" lines={2} label="Loading the births" />
			{:else}
				<stack-l space="var(--space-group)">
					{#each writable as birth (birth.engagementId)}
						{#if isAsked(birth)}
							<RadioGroup
								legend={birthLegend(birth.clientName, birth.times, timeZone, now)}
								name={nameId(birth.engagementId)}
								options={[
									...birth.coverOptions.map((option) => ({ value: option.staffId, label: option.name })),
									{ value: NOBODY_YET, label: 'Nobody on call' }
								]}
								value={draft.answers.cover[birth.engagementId]}
								onChange={(value) => draft.setCover(birth.engagementId, value)}
								error={errorOf(birth.engagementId)}
							/>
						{:else}
							<div>
								<Text text={birthLegend(birth.clientName, birth.times, timeZone, now)} step="label" />
								<Text text={nobodyElse(birth.clientName)} tone="variant" />
							</div>
						{/if}
					{/each}
					{#if births.length === 0}
						<Text text={notOnCallThen(journey.isAboutReader, draft.answers.staffName)} />
						<Link href={journey.href('when')} label="Change the time" />
					{:else if writable.length === 0}
						<Text text={ALL_ADDED} />
					{/if}
					{#if recorded.length > 0}
						<section>
							<stack-l space="var(--space-4)">
								<Heading level={2} text="Already added" />
								{#each recorded as birth (birth.engagementId)}
									<div>
										<Text text={birthLegend(birth.clientName, birth.existingGaps, timeZone, now)} step="label" />
										<Text text={isWritable(birth) ? 'Only the rest of the time is added.' : 'This birth is left as it is.'} tone="variant" />
										<Link href={engagementHref(birth.engagementId)} label={`Change it on ${birth.clientName}'s birth`} />
									</div>
								{/each}
							</stack-l>
						</section>
					{/if}
				</stack-l>
			{/if}
		{/snippet}
		{#snippet actions()}
			{#if writable.length > 0}
				<Button type="submit" label="Continue" />
			{/if}
		{/snippet}
	</QuestionPage>
</form>
