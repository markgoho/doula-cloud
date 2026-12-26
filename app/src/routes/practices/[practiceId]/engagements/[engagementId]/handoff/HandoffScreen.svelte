<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { loadClientRecord, type ClientDetail } from '#lib/clientDetail.js';
	import { isErased } from '#lib/clientStanding.js';
	import { callHref, formatPhoneNumber } from '#lib/contactDetails.js';
	import { formatInstantWithClock, formatPlannedVisit } from '#lib/dates.js';
	import { loadMessagesPage, loadVisitsPage } from '#lib/engagementDetail.js';
	import { loadEngagementOnCall, type EngagementOnCall } from '#lib/onCall.js';
	import { onCallClockOf } from '#lib/onCallClock.js';
	import { actorWords } from '#lib/actorWords.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { loadInstance, type Instance } from '#lib/planInstance.js';
	import { unreadWords } from '#lib/signalState.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import PlanInstanceView from '#lib/components/molecules/PlanInstanceView.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';
	import HandoffNotes from './HandoffNotes.svelte';
	import WrittenNote from './WrittenNote.svelte';
	import { answeredFields, answeredQuestions, newMessages, pregnancyLine, whoIsOn } from './handoff.js';
	import type { Properties } from './HandoffScreen.types.js';

	let { data }: Properties = $props();

	const now = new Date();
	const timeZone = $derived(data.session.timezone);
	const readerId = $derived(data.session.staffId);
	const reference = $derived({ practiceId: page.params.practiceId!, engagementId: page.params.engagementId! });
	const engagementHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]', reference));
	const isGone = $derived(isErased({ standing: data.clientStanding }));

	const clientRead = new PageRead<ClientDetail>({ hold: 'handoff-client', holdSearch: [] });
	const onCallRead = new PageRead<EngagementOnCall>({ hold: 'handoff-on-call', holdSearch: [] });
	const visitsRead = new PageRead<Awaited<ReturnType<typeof loadVisitsPage>>>({ hold: 'handoff-visits', holdSearch: [] });
	const messagesRead = new PageRead<Awaited<ReturnType<typeof loadMessagesPage>>>({ hold: 'handoff-messages', holdSearch: [] });
	const birthPlanRead = new PageRead<Instance | undefined>({ hold: 'handoff-birth-plan', holdSearch: [] });
	const carePlanRead = new PageRead<Instance | undefined>({ hold: 'handoff-care-plan', holdSearch: [] });

	const readClient = () => clientRead.load(() => loadClientRecord(apiFetchWithSession, reference.practiceId, data.clientId), '');
	const readOnCall = () =>
		onCallRead.load(() => loadEngagementOnCall(apiFetchWithSession, reference.practiceId, reference.engagementId), '');
	const readVisits = () => visitsRead.load(() => loadVisitsPage(apiFetchWithSession, reference, ''), '');
	const readMessages = () => messagesRead.load(() => loadMessagesPage(apiFetchWithSession, reference, ''), '');
	const readPlan = (read: PageRead<Instance | undefined>, planType: Instance['planType']) =>
		read.load(() => loadInstance(apiFetchWithSession, reference.practiceId, reference.engagementId, planType), '');
	const readBirthPlan = () => readPlan(birthPlanRead, 'birth_plan');
	const readCarePlan = () => readPlan(carePlanRead, 'care_plan');

	const hasBirthPlan = $derived(data.hasBirthPlan && data.offersBirthPlan);

	// The record's own copy opens the screen and the read behind it can say more, so each part is read when it is known to be there.
	function readWhen(isThere: () => boolean | undefined, read: () => unknown) {
		const isAsked = $derived(isThere() === true);
		$effect(() => {
			if (isAsked) untrack(() => void read());
		});
	}
	readWhen(() => !isGone, readClient);
	readWhen(() => true, readOnCall);
	readWhen(() => data.hasVisits, readVisits);
	readWhen(() => data.hasMessages, readMessages);
	readWhen(() => hasBirthPlan, readBirthPlan);
	readWhen(() => data.hasCarePlan, readCarePlan);

	const line = $derived(pregnancyLine(data, timeZone, now));
	const phone = $derived(clientRead.value?.phone); // contact:ignore -- dialed through callHref and drawn by formatPhoneNumber
	const callAddress = $derived(phone ? callHref(phone) : undefined);
	const callNumber = $derived(phone ? formatPhoneNumber(phone) : '');

	const on = $derived(onCallRead.value && whoIsOn(onCallRead.value, data.doulas, visitsRead.value?.next, readerId, onCallClockOf(data.session), now));
	const waiting = $derived(messagesRead.value && newMessages(messagesRead.value));
	const hasAnswers = (instance: Instance | undefined) => instance !== undefined && answeredFields(instance).length > 0;
	// Allergies are one of the Practice's own questions, and this page is where the Doula walking in looks for them (#4902).
	const questions = $derived(answeredQuestions(clientRead.value?.resolvedFields ?? []));
	const lastVisit = $derived(visitsRead.value?.last);
</script>

{#snippet section(id: string, title: string, read: PageRead<unknown>, retry: () => void, isShown: boolean, body: Snippet)}
	{#if !read.isLoaded || isShown}
		<section aria-labelledby={id}><!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
			<Heading level={2} text={title} {id} />
			{#if read.isLoaded}
				{@render body()}
			{:else if read.state.status === 'failed'}
				<Notice variant="error" message={unreadWords("We couldn't load this.")} />
				<div><Button label="Try again" ariaLabel="Try again: {title}" variant="secondary" onClick={retry} /></div>
			{:else}
				<Skeleton label="Loading {title}" />
			{/if}
		</section>
	{/if}
{/snippet}

{#snippet onCallBody()}
	{#if on?.line}<Text text={on.line} />{/if}
	{#if on && on.rows.length > 0}<SummaryList rows={on.rows} />{/if}
{/snippet}

{#snippet questionsBody()}
	<SummaryList rows={questions} />
{/snippet}

{#snippet messagesBody()}
	{#each waiting?.shown as message (message.messageId)}
		<WrittenNote
			words={message.body || message.attachmentFilename!}
			who={message.senderName}
			at={message.createdAt}
			when={formatInstantWithClock(message.createdAt, timeZone)}
		/>
	{/each}
	<div><Link href="{engagementHref}#messages" label="Messages" /></div>
{/snippet}

{#snippet lastVisitBody()}
	{#if lastVisit?.notes}
		<WrittenNote
			words={lastVisit.notes}
			who={actorWords(lastVisit.staffName, lastVisit.staffId, readerId)}
			at={lastVisit.scheduledAt}
			when={formatPlannedVisit(lastVisit, timeZone, now)}
		/>
	{/if}
{/snippet}

{#snippet plan(instance: Instance | undefined)}
	{#if instance}
		<PlanInstanceView fields={answeredFields(instance)} answers={instance.answers} headingLevel={3} />
	{/if}
{/snippet}
{#snippet birthPlanBody()}{@render plan(birthPlanRead.value)}{/snippet}
{#snippet carePlanBody()}{@render plan(carePlanRead.value)}{/snippet}

<DocumentPage title="Handoff for {data.clientDisplayName}" backHref={engagementHref} backLabel={data.clientName}>
	{#snippet content()}
		{#if line || !isGone}<div class="first">
			{#if line}<Text text={line} />{/if}
			{#if callAddress}
				<Link href={callAddress} label={callNumber} ariaLabel="Call {data.clientName}, {callNumber}" variant="outline" icon="phone-call" />
			{:else if clientRead.state.status === 'failed'}
				<Notice variant="error" message={unreadWords("We couldn't load the phone number.")} />
				<Button label="Try again" ariaLabel="Try again: phone number" variant="secondary" onClick={readClient} />
			{:else if !isGone && !clientRead.isLoaded}
				<span class="reserved" aria-hidden="true"><Link href="#handoff-notes" label="(585) 555-0142" variant="outline" icon="phone-call" /></span><!-- contact:ignore -- a hidden placeholder that holds the number's width -->
			{/if}
		</div>{/if}
		<HandoffNotes {reference} {timeZone} staffId={readerId} canAdd={data.clientStanding === 'live'} />
		{@render section('handoff-on-call', on?.title ?? 'On call', onCallRead, readOnCall, Boolean(on), onCallBody)}
		{#if !isGone}
			{@render section('handoff-questions', 'Practice questions', clientRead, readClient, questions.length > 0, questionsBody)}
		{/if}
		{#if data.hasMessages}
			{@render section('handoff-messages', waiting?.words ?? 'New messages', messagesRead, readMessages, Boolean(waiting), messagesBody)}
		{/if}
		{#if data.hasVisits}
			{@render section('handoff-last-visit', 'Last Visit', visitsRead, readVisits, Boolean(lastVisit?.notes), lastVisitBody)}
		{/if}
		{#if hasBirthPlan}
			{@render section('handoff-birth-plan', 'Birth Plan', birthPlanRead, readBirthPlan, hasAnswers(birthPlanRead.value), birthPlanBody)}
		{/if}
		{#if data.hasCarePlan}
			{@render section('handoff-care-plan', 'Care Plan', carePlanRead, readCarePlan, hasAnswers(carePlanRead.value), carePlanBody)}
		{/if}
	{/snippet}
</DocumentPage>

<style>
	@layer components {
		.first {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-3) var(--space-5);
		}

		section {
			display: grid;
			gap: var(--space-4);
			min-inline-size: 0;
		}

		.reserved {
			visibility: hidden;
		}
	}
</style>
