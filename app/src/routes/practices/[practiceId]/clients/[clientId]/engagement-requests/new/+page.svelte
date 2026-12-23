<script lang="ts">
	/*
	 * The Engagement Request screen (#496, ADR-0017): "Start new work with
	 * her", off the Client detail hub. The Doula states the kind and due
	 * date as part of the ask; the approver later approves or refuses
	 * exactly what was described and cannot amend it. Where the requester
	 * already holds approval authority (an Owner or an Admin), the request
	 * and its approval collapse into one act server-side
	 * (engagementrequest.RequestHandler) -- this screen only reads the
	 * response's state to know which happened.
	 *
	 * It is also the second screen of a new Client's flow (#1611): the
	 * name question's save opens it. An approved start ends on the
	 * Engagement's page; a request that waits ends on her record.
	 *
	 * She also answers "Who is the Doula?" (#1596, ADR-0017's amendment on
	 * #1515): one Doula from the list, or "No Doula". The list is the
	 * server's (engagementrequest.DoulasHandler) -- the roster for an Owner
	 * or an Admin, herself alone for anybody else -- and so is the one fact
	 * that selects an answer when the form opens: she is the only Doula at
	 * the Practice. In every other case nothing is selected and the submit
	 * is refused until she chooses. That pre-selection is a recorded
	 * departure from GOV.UK (docs/design/govuk-alignment.md). Radios up to
	 * seven Doulas, so "No Doula" is on screen beside her own name and
	 * one press away. Past seven it is a select (#2034, `DOULA_RADIOS_MAX`):
	 * fifteen radios made a 2,000px page, and the select lists her own name
	 * and "No Doula" first, where it opens.
	 *
	 * Two button labels, not one, read from the signed-in Staff member's
	 * own roles -- practices/[practiceId]/+layout.ts's already-resolved
	 * Membership (#835), the same UX-only mirror of the BFF's role gate
	 * the billing and website settings screens already use.
	 * The sentence that says what the start uses and what is left after it
	 * (#1612) is Owner/Admin only,
	 * because reading the balance at all is (billing.GetBalanceHandler is
	 * ownerAndAdmin-gated, ADR-0008): a Doula's screen never attempts the
	 * call.
	 *
	 * AC4's "returns to the same, unlost form": Stripe's Checkout success
	 * and cancel URLs are hardcoded to the Billing page
	 * (billing/stripe_api_client.go), so there is no server-side way to
	 * carry a return-to URL through that round trip. sessionStorage carries
	 * the typed draft instead -- saved only at the moment an empty balance
	 * is discovered, restored on the next mount, and cleared on a
	 * successful submit, so a reader who never hits it never touches
	 * storage at all.
	 */
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { knownAsFrom } from '#lib/intakeJourney.js';
	import { requestSent } from '#lib/clientOutcomes.js';
	import { gotoWithOutcome, takeOutcome } from '#lib/outcome.js';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { isOwnerOrAdmin } from '#lib/roles.js';
	import { creditCount, loadBalance } from '#lib/billing.js';
	import type { ClientDetail } from '#lib/clientDetail.js';
	import { loadClientRecordOrFollow } from '#lib/clientSurvivor.js';
	import { firstName, fullName } from '#lib/personName.js';
	import { formatClientSince } from '#lib/dates.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import type { PracticeSession } from '../../../../+layout.js';
	import {
		NO_DOULA_YET,
		doulaOptions,
		doulaSelectOptions,
		initialDoulaAnswer,
		kindLabel,
		isDoulaSelect,
		loadRequestDoulas,
		requestEngagement,
		type NewEngagementRequest,
		type RequestDoulas
	} from '#lib/engagementRequest.js';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { pageReadWords } from '#lib/readWords.js';
	import JourneyReadFailed from '../../../questions/JourneyReadFailed.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import VerificationLink from '#lib/components/molecules/VerificationLink.svelte';
	import { isUnverifiedRefusal } from '#lib/emailVerification.js';
	import { FormSubmission, orThrownErrors, type FormError } from '#lib/formSubmission.svelte.js';

	const KIND_NAME = 'engagement-request-kind';
	const kindFieldId = `${KIND_NAME}-birth`;
	const dueDateId = 'engagement-request-due-date';
	const DOULA_NAME = 'engagement-request-doula';
	const noteId = 'engagement-request-note';

	// What intake's save did, when a new Client's flow led here (#1710).
	// Read once, while the page renders, so a reload says nothing.
	const outcome = takeOutcome(page.url);

	// Her record and the Doula roster, read as one.
	const detailRead = new PageRead<ClientDetail>();
	const detail = $derived(detailRead.value);
	let doulas = $state<RequestDoulas | undefined>();
	// Resolved once by practices/[practiceId]/+layout.ts (#835), not a
	// fetch of this page's own.
	const session = $derived((page.data as { session: PracticeSession }).session);
	let balance = $state<number | undefined>();
	// The balance in words, "3 Welcome credits" or "N Credits" (#1612).
	let balanceCount = $state('');

	let kind = $state<'' | 'birth' | 'postpartum'>('');
	let dueDate = $state('');
	let note = $state('');
	// A staff id, NO_DOULA_YET, or '' while she has not answered.
	let doula = $state('');

	const submission = new FormSubmission();
	// The last press was refused for an unverified address (#4319).
	let isUnverified = $state(false);

	const isApprover = $derived(isOwnerOrAdmin(session));
	const doulaChoices = $derived(doulas ? doulaOptions(doulas.items, session.staffId) : []);
	const isDoulaSelectShown = $derived(doulas ? isDoulaSelect(doulas.items) : false);
	// A refusal about the question points at the select, or at the radios'
	// first option, which is where GOV.UK sends an error link for a radio
	// group. The first option is the first person in the list, or "No
	// Doula yet" at a Practice with nobody to name.
	const doulaFieldId = $derived(
		isDoulaSelectShown ? DOULA_NAME : radioFieldId(DOULA_NAME, doulaChoices[0]?.value ?? NO_DOULA_YET)
	);
	// The BFF's own field names (engagementrequest.RequestBody's json
	// tags) mapped onto this form's controls, so a refusal it names lands
	// on the right one (#488).
	const requestFieldIds = $derived({ kind: kindFieldId, dueDate: dueDateId, doulaStaffId: doulaFieldId });
	// The empty-balance path is offered before the attempt as well as
	// after it (#1235): the balance is already loaded, so an approver on
	// an empty Practice is told she has nothing to spend rather than
	// reading "it has -1" or discovering it by pressing submit.
	// `balance <= 0` reads as "nothing to spend" because this request
	// always uses exactly one Credit (the hardcoded "uses 1 Credit" in the
	// sentence below) -- the same fixed cost the approval screen's own
	// `isBalanceEmpty` bakes into `balanceAfter < 0`. `isApprover &&` is
	// belt-and-braces: `balance` is only ever set for an approver below,
	// but the empty check should not depend on that living two functions
	// away to stay true.
	const isBalanceEmpty = $derived(isApprover && balance !== undefined && balance <= 0);
	// ADR-0017's second-live-Engagement warning, read from the Client detail
	// already loaded rather than a separate call -- "warns, never refuses"
	// at request time so the requester can reconsider before submitting.
	const hasLiveEngagement = $derived(
		detail !== undefined && detail.engagements.some((engagement) => engagement.status !== 'completed')
	);
	// AC1's two button labels: an Owner or Admin reads as the purchase she
	// is making (ADR-0017's solo-Practice collapse), a Doula reads as the
	// ask she is sending. The heading says the same words with her full
	// name; the button, like every line under the heading, says her first
	// name (the brief's Voice rule 2, #2115).
	function submitLabelFor(name: string): string {
		return isApprover ? `Start new work with ${name}` : `Ask to start new work with ${name}`;
	}
	const title = $derived(detail ? submitLabelFor(fullName(detail)) : 'Start new work');
	const submitLabel = $derived(detail ? submitLabelFor(firstName(detail)) : '');
	// #2186: a press the balance refuses is an entry in the error summary,
	// which takes focus and announces it, and the entry links to the
	// Credits screen, where the fix is (ErrorSummary's `href`, #2049).
	// "None left" because this start always uses exactly one Credit.
	function creditRefusal(): FormError {
		return {
			message: `Buy credits to start new work with ${firstName(detail!)}. This Practice has none left.`,
			href: billingHref()
		};
	}
	// While the summary says it, the notice the form opened with does not
	// say it a second time beside it: one refusal, in one alert region.
	const isCreditRefusalShown = $derived(submission.errors.some((entry) => entry.href === billingHref()));
	const isBalanceNoticeShown = $derived(isBalanceEmpty && !isCreditRefusalShown);
	const caption = $derived(
		detail
			? `${fullName(detail)} · Client since ${formatClientSince(detail.createdAt, practiceTimeZone())}`
			: ''
	);
	const hasIntroContent = $derived(
		Boolean(caption) || hasLiveEngagement || isBalanceNoticeShown || (isApprover && balance !== undefined && !isBalanceEmpty)
	);

	function detailHref(): string {
		return resolve('/practices/[practiceId]/clients/[clientId]', {
			practiceId: page.params.practiceId!,
			clientId: page.params.clientId!
		});
	}

	function billingHref(): string {
		return resolve('/practices/[practiceId]/settings/credits', { practiceId: page.params.practiceId! });
	}

	function draftKey(): string {
		return `engagement-request-draft:${page.params.clientId}`;
	}

	interface Draft {
		kind: '' | 'birth' | 'postpartum';
		dueDate: string;
		note: string;
		// Optional: a draft saved before the question existed has none.
		doula?: string;
	}

	// Saved at the moment an empty balance is discovered -- either the
	// pre-submit $effect below, reading the balance already on screen, or
	// the 402 branch, for the race where it was not yet empty at load --
	// and read back once on mount, see the header comment. Wrapped in
	// try/catch because sessionStorage can throw in a private window with
	// site data blocked, and losing a draft is a far smaller failure than
	// losing the screen.
	function saveDraft() {
		try {
			sessionStorage.setItem(draftKey(), JSON.stringify({ kind, dueDate, note, doula } satisfies Draft));
		} catch {
			// Best effort: the round-trip back to Buy Credits still works,
			// she just retypes.
		}
	}

	function restoreDraft() {
		try {
			const saved = sessionStorage.getItem(draftKey());
			if (!saved) return;
			const parsed = JSON.parse(saved) as Draft;
			kind = parsed.kind;
			dueDate = parsed.dueDate;
			note = parsed.note;
			doula = parsed.doula ?? '';
		} catch {
			// A corrupted or unreadable draft is no worse than no draft.
		}
	}

	function clearDraft() {
		try {
			sessionStorage.removeItem(draftKey());
		} catch {
			// Nothing left to clean up if storage was never reachable.
		}
	}

	// Saved proactively whenever a zero balance is already on screen, not
	// only after a 402 (#1235) -- so a reader who types before or after
	// noticing the Buy Credits link doesn't lose it on that round trip.
	// Reading kind/dueDate/note/doula inside saveDraft() during this effect's own
	// run is what makes it re-save on every keystroke while true.
	$effect(() => {
		if (isBalanceEmpty) saveDraft();
	});

	/*
	 * The due date is asked for on both kinds and demanded only on birth
	 * work. ADR-0017 makes `due_date` nullable "because a postpartum-only
	 * Engagement has none", and `parseRequestBody` accepts an empty
	 * dueDate, so demanding one on postpartum would refuse a request the
	 * endpoint and the schema both allow. It stays optional rather than
	 * hidden on postpartum: a postpartum package bought before the birth
	 * has a due date the approver wants to see.
	 */
	const isDueDateRequired = $derived(kind === 'birth');

	function findRefusals(): FormError[] {
		const found: FormError[] = [];
		if (kind === '')
			found.push({ message: 'Select whether this is birth or postpartum work', targetId: kindFieldId });
		if (isDueDateRequired && dueDate.trim() === '')
			found.push({ message: 'Enter the due date', targetId: dueDateId });
		if (doula === '')
			found.push({ message: 'Select who the Doula is, or select No Doula', targetId: doulaFieldId });
		// A balance already known to be empty is said beside the questions
		// still unanswered, so one press tells her everything in the way.
		// With every question answered the press still goes to the BFF,
		// which is what refuses it (its 402, below): the balance on screen
		// was read when the form opened, and Credits bought since then in
		// another tab would make it stale.
		if (isBalanceEmpty && found.length > 0) found.push(creditRefusal());
		return found;
	}

	async function loadRecord() {
		const isLoaded = await detailRead.load(async () => {
			const [client, roster] = await Promise.all([
				loadClientRecordOrFollow(apiFetchWithSession, page.params.practiceId!, page.params.clientId!, (survivorId) =>
					resolve('/practices/[practiceId]/clients/[clientId]/engagement-requests/new', { practiceId: page.params.practiceId!, clientId: survivorId })
				),
				loadRequestDoulas(apiFetchWithSession, page.params.practiceId!)
			]);
			// A restored draft keeps its answer where the list still offers
			// it. Anything else -- no draft, or a draft naming a person who
			// is no longer in the list -- takes the opening answer: herself
			// where she is the only Doula at the Practice, and nothing
			// otherwise.
			const isOffered = doulaOptions(roster.items, session.staffId).some((option) => option.value === doula);
			if (!isOffered) doula = initialDoulaAnswer(roster, session.staffId);
			doulas = roster;
			return client;
		}, pageReadWords);
		// Her record is drawn while an approver's balance is still on its
		// way; a balance that cannot be read fails the page, as her record
		// would have.
		if (!isLoaded || !isApprover) return;
		try {
			const balancePage = await loadBalance(apiFetchWithSession, page.params.practiceId!);
			balance = balancePage.balance;
			balanceCount = creditCount(balancePage);
		} catch (error) {
			detailRead.fail(pageReadWords(error));
		}
	}

	onMount(() => {
		restoreDraft();
		return loadRecord();
	});

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();

		isUnverified = false;

		await submission.run(async () => {
			const refusals = findRefusals();
			if (refusals.length > 0) return refusals;

			// Safe: findRefusals above already refused an empty kind, so a
			// refusals.length === 0 reader always has one of the two values.
			// It refused an unanswered Doula question too, so `doula` is a
			// staff id or "No Doula", which travels as no doulaStaffId at all.
			const request: NewEngagementRequest = {
				kind: kind as 'birth' | 'postpartum',
				dueDate,
				note,
				doulaStaffId: doula === NO_DOULA_YET ? undefined : doula
			};

			let result;
			try {
				result = await requestEngagement(apiFetchWithSession, page.params.practiceId!, page.params.clientId!, request);
			} catch (error) {
				if (!isUnverifiedRefusal(error)) throw error;
				// Verifying opens the mail's link, so the answers are kept
				// for a reload as they are for a trip to buy Credits.
				isUnverified = true;
				saveDraft();
				return [{ message: `Verify your email address to start new work with ${firstName(detail!)}.` }];
			}
			if (result.noCredits) {
				// The race (#2186): a balance that held a Credit when the form
				// opened holds none now. Reading it as empty takes the stale
				// "After this, it has N" sentence off the screen.
				balance = 0;
				saveDraft();
				return [creditRefusal()];
			}
			clearDraft();
			// #1611: an approved start has an Engagement, and the flow ends
			// on it with a message that the work started. A request that
			// waits for an approver has none yet, so it lands on her record,
			// where the pending block is, with a message that the request
			// is sent (#1710). `engagementId` is set on an approved outcome
			// and only there. The form renders no fields before her record
			// loads, so `detail` is here.
			const { engagementId } = result.outcome;
			const name = knownAsFrom(detail!);
			await (engagementId
				? gotoWithOutcome(
						resolve('/practices/[practiceId]/engagements/[engagementId]', {
							practiceId: page.params.practiceId!,
							engagementId
						}),
						`${kindLabel(request.kind)} work with ${name} started.`
					)
				: gotoWithOutcome(`${detailHref()}#care`, requestSent(request.kind)));
		}, orThrownErrors(requestFieldIds));
	}
</script>

{#snippet errorSummary()}
	<stack-l space="var(--space-4)">
		<ErrorSummary errors={submission.errors} />
		{#if isUnverified}
			<VerificationLink />
		{/if}
	</stack-l>
{/snippet}

{#snippet formIntro()}
	<stack-l space="var(--space-4)">
		{#if caption}
			<Text tone="muted" text={caption} />
		{/if}
		{#if hasLiveEngagement}
			<Notice
				variant="info"
				message="{detail ? firstName(detail) : 'This Client'} already has live work. {isApprover ? 'You can still start a second piece of work.' : 'A second piece of work does not stop this request.'}"
			/>
		{/if}

		{#if isBalanceNoticeShown}
			<Notice variant="error" message="There are no Credits left on this Practice's balance." />
			<Link href={billingHref()} label="Buy credits" />
		{:else if isApprover && balance !== undefined && !isBalanceEmpty}
			<!--
				#1612: one sentence, where a list of "Credit cost" and "Balance
				after" was. "Welcome credits" by the empty Practice's rule
				(`creditCount`). A fact, not a live region; no price (#285).
				The balance is read after the Client, so `detail` is here.
			-->
			<Text
				text="Starting work with {firstName(detail!)} uses 1 Credit. This Practice has {balanceCount}. After this, it has {balance - 1}."
			/>
		{/if}
	</stack-l>
{/snippet}

{#snippet requestFields()}
	<RadioGroup
		legend="Kind of work"
		name={KIND_NAME}
		error={submission.errorFor(kindFieldId)}
		options={[
			{ value: 'birth', label: 'Birth' },
			{ value: 'postpartum', label: 'Postpartum' }
		]}
		value={kind}
		onChange={(value: string) => (kind = value as 'birth' | 'postpartum')}
	/>
	<LabeledField
		id={dueDateId}
		label="Due date"
		hint="Needed for birth work. Optional for postpartum work."
		error={submission.errorFor(dueDateId)}
	>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				type="date"
				value={dueDate}
				onInput={(v) => (dueDate = v)}
				required={isDueDateRequired}
			/>
		{/snippet}
	</LabeledField>
	{#if isDoulaSelectShown}
		<!-- #2034: past DOULA_RADIOS_MAX, a select (engagementRequest.ts). -->
		<LabeledField id={doulaFieldId} label="Who is the Doula?" error={submission.errorFor(doulaFieldId)}>
			{#snippet children({ id, describedBy, invalid })}
				<Select
					{id}
					{describedBy}
					{invalid}
					options={doulaSelectOptions(doulas!.items, session.staffId)}
					placeholder="Choose a Doula"
					value={doula}
					onChange={(value: string) => (doula = value)}
					required
				/>
			{/snippet}
		</LabeledField>
	{:else}
		<RadioGroup
			legend="Who is the Doula?"
			name={DOULA_NAME}
			error={submission.errorFor(doulaFieldId)}
			options={doulaChoices}
			value={doula}
			onChange={(value: string) => (doula = value)}
		/>
	{/if}
	<!--
		#1512: an Owner or an Admin approves her own request in the same
		act, so nobody else reads the note and the field says nothing about
		an approver. A request that waits says who reads it. "(optional)"
		ends the label, the way every optional question in the app says it
		(docs/design/govuk-alignment.md, Question pages).
	-->
	<LabeledField
		id={noteId}
		label="Note (optional)"
		hint={isApprover ? undefined : 'An Owner or an Admin reads this with your request.'}
	>
		{#snippet children({ id, describedBy, invalid })}
			<Textarea {id} {describedBy} {invalid} value={note} onInput={(v) => (note = v)} />
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet formActions()}
	<Button type="submit" label={submitLabel || 'Continue'} loading={submission.isSubmitting} />
	<!--
		#1611: leaving the form leaves the Client saved and nothing
		started, so nothing is canceled. A link says where it goes
		(ADR-0021). Before her record loads the name is not known, and the
		words say "the Client".
	-->
	<Link
		href="{detailHref()}#care"
		label="Go to {detail ? `${firstName(detail)}'s` : "the Client's"} record without starting work"
		variant="secondary"
	/>
{/snippet}

{#if detailRead.state.status === 'failed'}
	<JourneyReadFailed
		{title}
		message={detailRead.state.message}
		recordHref={detailHref()}
		onRetry={loadRecord}
	/>
{:else}
	<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `FormPage` stacks each fieldset's content itself, so the `<form>` here owns the submit and arranges nothing; a `StackedForm` would put a second, empty stack around one child. -->
	<form onsubmit={handleSubmit} novalidate>
		<FormPage
			{title}
			backHref="{detailHref()}#care"
			intro={hasIntroContent ? formIntro : undefined}
			{outcome}
			fieldsets={detail ? [{ content: requestFields }] : []}
			errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
			actions={formActions}
			read={detailRead.frame('Loading the Client')}
		/>
	</form>
{/if}
