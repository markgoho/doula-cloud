<script lang="ts">
	/*
	 * The end of recording a time a Doula cannot be reached (#2934, GOV.UK's
	 * Check answers pattern): the time and, for each birth, who is covering,
	 * with a way back to each, and the one write. The births are asked of the
	 * BFF again, so what is shown is what a press records; if they changed
	 * since step 3 the write is refused and step 3 opens on the new set.
	 */
	import { goto } from '$app/navigation';
	import { apiFetchWithSession } from '#lib/api.js';
	import type { ApierrCode } from '#lib/bff.generated.js';
	import { cannotBeReachedDraft as draft } from '#lib/cannotBeReachedDraft.svelte.js';
	import {
		coverAnswer,
		coverFor,
		isAsked,
		isPartlyAdded,
		isWritable,
		nobodyElseOn,
		previewGaps,
		recordGaps,
		recordButton,
		recordedMessage,
		timesWords,
		type GapPreview,
		type PreviewBirth
	} from '#lib/cannotBeReached.js';
	import { formatGapTimes } from '#lib/coverageGap.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import CheckAnswers, { type AnswerSection } from '#lib/components/templates/CheckAnswers.svelte';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import { errorsFromCause, RefusalError } from '#lib/formErrors.js';
	import { firstWord } from '#lib/nonEmpty.js';
	import { ON_CALL_READ } from '#lib/onCall.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { instantFromWall } from '#lib/zonedTime.js';
	import { JOURNEY_NAME, Journey } from '../journey.svelte.js';

	const journey = new Journey();
	const now = new Date();
	const submission = new FormSubmission();

	let preview = $state.raw<GapPreview>();
	let failure = $state('');

	const timeZone = $derived(journey.session.timezone);
	const writable = $derived((preview?.births ?? []).filter(isWritable));
	const startsAt = $derived(instantFromWall(draft.answers.startsAt, timeZone));
	const endsAt = $derived(instantFromWall(draft.answers.endsAt, timeZone));
	const coveringName = (birth: PreviewBirth) =>
		birth.coverOptions.find((option) => option.staffId === coverFor(birth, draft.answers.cover))?.name;

	$effect(() => {
		const { startsAt: from, endsAt: until } = draft.answers;
		if (!journey.staffId) void goto(journey.href('doula'), { replaceState: true });
		else if (!from || !until) void goto(journey.href('when'), { replaceState: true });
	});

	async function read() {
		failure = '';
		preview = undefined;
		if (!journey.staffId || Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) return;
		try {
			preview = await previewGaps(apiFetchWithSession, journey.practiceId, journey.staffId, startsAt, endsAt);
			if (preview.births.every((birth) => !isWritable(birth))) {
				draft.update({ skipsCover: false });
				void goto(journey.href('cover'), { replaceState: true });
			}
		} catch (error) {
			failure = errorsFromCause(error)[0].message;
		}
	}
	void read();

	const sections = $derived.by<AnswerSection[]>(() => {
		if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) return [];
		const answers = [];
		if (journey.asksWhich) {
			answers.push({ label: 'Doula', value: draft.answers.staffName, changeHref: journey.href('doula'), changes: 'Doula' });
		}
		answers.push(
			{
				label: 'When',
				value: formatGapTimes(startsAt.toISOString(), endsAt.toISOString(), timeZone, now),
				changeHref: journey.href('when'),
				changes: 'time'
			},
			{ label: 'Reason', value: draft.answers.reason.trim() || 'Not given', changeHref: journey.href('when'), changes: 'reason' }
		);
		if (writable.length > 0 && writable.every((birth) => !isAsked(birth) && !isPartlyAdded(birth))) {
			answers.push({
				label: 'Cover',
				value: nobodyElseOn(writable.length),
				changeHref: journey.href('when'),
				changes: 'the time'
			});
		} else for (const birth of writable) {
			answers.push({
				label: birth.clientName,
				value: [coverAnswer(coveringName(birth)), isPartlyAdded(birth) && timesWords(birth.times, timeZone, now)].filter(Boolean).join(', '),
				...(isAsked(birth)
					? { changeHref: journey.href('cover'), changes: `who is covering ${birth.clientName}'s birth` }
					: { changeHref: journey.href('when'), changes: `the time for ${birth.clientName}'s birth` })
			});
		}
		return [{ answers }];
	});

	async function backToCover() {
		draft.update({ skipsCover: false });
		await goto(journey.href('cover', { changed: 'true' }));
	}

	async function record() {
		await submission.run(async () => {
			const chosen = writable.map((birth) => ({ birth, cover: coverFor(birth, draft.answers.cover) }));
			if (chosen.length === 0 || chosen.some((entry) => entry.cover === undefined)) {
				await backToCover();
				return;
			}
			try {
				const gaps = await recordGaps(apiFetchWithSession, journey.practiceId, {
					staffId: journey.staffId,
					startsAt: startsAt.toISOString(),
					endsAt: endsAt.toISOString(),
					reason: draft.answers.reason.trim() || undefined,
					births: chosen.map((entry) => ({ engagementId: entry.birth.engagementId, coveringStaffId: entry.cover || undefined }))
				});
				const subject = journey.isAboutReader ? 'you' : firstWord(draft.answers.staffName);
				const birthsOf = (some: typeof gaps) => new Set(some.map((gap) => gap.engagementId)).size;
				const message = recordedMessage(subject, birthsOf(gaps), birthsOf(gaps.filter((gap) => !gap.coveringStaffId)), journey.isTold);
				await gotoWithOutcome(journey.rosterHref, message, { invalidate: [ON_CALL_READ] });
				draft.clear();
			} catch (error) {
				if (error instanceof RefusalError && error.code === ('FAILED_PRECONDITION' satisfies ApierrCode)) {
					await backToCover();
					return;
				}
				throw error;
			}
		}, orThrownMessage);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#if failure}
	<ReadFailure message={failure} onRetry={read} />
{:else if !preview}
	<Skeleton variant="row" lines={4} label="Loading the births" />
{:else}
	<CheckAnswers
		journey={JOURNEY_NAME}
		steps={journey.steps('check').map((step) => ({ ...step, status: 'completed' }))}
		backHref={journey.backFrom('check')}
		title="Check the time away before adding it"
		{sections}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	>
		{#snippet actions()}
			<Button label={recordButton(writable.length)} loading={submission.isSubmitting} onClick={record} />
		{/snippet}
	</CheckAnswers>
{/if}
