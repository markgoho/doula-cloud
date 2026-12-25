<script lang="ts">
	/*
	 * Where a Practice answers Stripe's website question (#440).
	 *
	 * Stripe's hosted onboarding demands a website from every connected
	 * account. #421 walked what happens when it does not get one: the field
	 * accepts empty, she completes every remaining step, submits, and comes
	 * back to us "done" with charges_enabled false and nothing on screen
	 * saying why. So she is asked here, before she is ever sent to Stripe,
	 * and #442 makes the payments screen refuse to open the flow until this
	 * page has an answer.
	 *
	 * Two answers, and both are real. The fourteen-doula agency almost
	 * certainly has a website already and says so in one click; the solo
	 * doula who has only an Instagram profile gets a page published for her
	 * at doula.cloud/p/<slug> (#441) rather than being told to go and build
	 * a website first.
	 *
	 * The hosted page asks her for exactly two things, because they are the
	 * only two nobody else can supply -- what she offers, and what happens
	 * when a Client cancels. Everything else the page carries is assembled
	 * from what she has already told us. A blank box for the rest would let
	 * her publish something Stripe rejects.
	 *
	 * Publishing is a second step on purpose: this is GOV.UK's
	 * check-your-answers shape, and what she is about to do is put words
	 * under our domain that Stripe reviews and Clients read.
	 */
	import { keepsAnswers } from '#lib/components/keepsTyped.svelte.js';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { onSettingSaved } from '#lib/settingContext.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatInstant } from '#lib/dates.js';
	import { isOwner, isOwnerOrAdmin } from '#lib/roles.js';
	import {
		loadWebsite,
		saveWebsite,
		WebsiteValidationError,
		MAX_FACT_LENGTH,
		type PracticeWebsite
	} from '#lib/website.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { FROM_GETTING_PAID_QUERY, websiteSavedMessage } from '../payments/gettingPaid.js';
	import type { PracticeSession } from '../../+layout.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import type { FormError } from '#lib/formErrors.js';

	const onSaved = onSettingSaved();

	type Choice = '' | 'own' | 'hosted';
	type Fact = 'ownUrl' | 'serviceDescription' | 'cancellationPolicy';

	/* A saved answer as a summary row. `change` is what its Change opens:
	   one question here, the whole set (`'mode'`), or the Practice name's
	   own screen, since the business name is that setting. */
	interface AnswerRow extends SummaryListRow {
		href?: string;
		change?: Fact | 'mode' | 'name';
	}
	const site = new PageRead<PracticeWebsite>();
	const current = $derived(site.value);
	// Both come off practices/[practiceId]/+layout.ts's already-resolved
	// read (#835), not a fetch this page makes itself: the Practice's
	// name -- which the hosted page shows as the business name -- and the
	// caller's roles: only an Owner or an Admin is offered the questions and their
	// buttons, which are absent for anybody else, never disabled (#1968).
	const session = $derived((page.data as { session: PracticeSession }).session);
	let practiceName = $derived(session.practiceName);
	let isPracticeOwner = $derived(isOwner(session));
	let canChangeWebsite = $derived(isOwnerOrAdmin(session));

	/* MO-G15 (#2196): Getting paid sends her here before it offers Connect
	   Stripe, and marks the link so. A save then takes her back there,
	   saying what it did, instead of leaving her to find the way back. */
	const isFromGettingPaid = $derived(page.url.search === `?${FROM_GETTING_PAID_QUERY}`);
	const gettingPaidHref = $derived(
		resolve('/practices/[practiceId]/settings/payments', { practiceId: page.params.practiceId! })
	);

	/* 'answers' collects, 'facts' asks a page's two facts on a page of their
	   own (#2302: GOV.UK puts a follow-up with more than one part on the
	   next page, not in a reveal), 'review' shows the assembled page back
	   to her, 'saved' is the state she lands in after a successful write
	   and the one she meets on every later visit. */
	let step = $state<'answers' | 'facts' | 'review' | 'saved'>('answers');
	/* The steps swap in place at one address, so no navigation tells a
	   screen reader the page changed (#2561): each move she makes puts focus
	   on the new step's heading. The first arrival is not a move. */
	let hasMoved = $state(false);
	let isReady = $state(false);
	function goTo(next: typeof step) {
		hasMoved = true;
		step = next;
	}
	/* Which one question a row's Change opened (#2047), or `undefined`
	   for the whole set: the first answer, and a change of how Clients
	   find her, which brings its own follow-up question with it. */
	let editing = $state<Fact | undefined>();
	const isEditingFact = $derived(editing === 'serviceDescription' || editing === 'cancellationPolicy');
	let choice = $state<Choice>('');
	let ownUrl = $state('');
	let serviceDescription = $state('');
	let cancellationPolicy = $state('');
	let fieldErrors = $state<Record<string, string>>({});
	let submitError = $state('');
	let isSubmitting = $state(false);

	let descriptionRemaining = $derived(MAX_FACT_LENGTH - [...serviceDescription].length);
	let policyRemaining = $derived(MAX_FACT_LENGTH - [...cancellationPolicy].length);

	onMount(async () => {
		const isLoaded = await site.load(
			() => loadWebsite(apiFetchWithSession, page.params.practiceId!),
			"We couldn't load your website settings."
		);
		if (!isLoaded) return;
		const loaded = site.value!;

		/* Whatever she has already said is what the form starts from, so
		   coming back to change one word does not mean retyping the rest. */
		ownUrl = loaded.ownUrl;
		serviceDescription = loaded.serviceDescription;
		cancellationPolicy = loaded.cancellationPolicy;
		if (loaded.mode !== 'undeclared') {
			choice = loaded.mode;
			step = 'saved';
		} else if (!canChangeWebsite) {
			/* #1968 (ADR-0055: no disabled submit button). Only an Owner
			   or an Admin answers this, so anybody else is never handed the questions
			   and a Save or Publish page she cannot press: she reads that
			   it is not answered yet, above the Notice saying whose it is.
			   The BFF refuses her PUT whatever the screen draws. */
			step = 'saved';
		}
		isReady = true;
	});

	// The saved step holds nothing typed, so going back to it drops what was.
	const answersNow = $derived({ step, ...(step !== 'saved' && { typed: { editing, choice, ownUrl, serviceDescription, cancellationPolicy } }) });
	keepsAnswers('website', () => (isReady && canChangeWebsite ? answersNow : undefined), (kept) => {
		({ step } = kept);
		if (kept.typed) ({ editing, choice, ownUrl, serviceDescription, cancellationPolicy } = kept.typed);
	});

	/*
	 * The ids the error summary links to (#467). The radio group's are
	 * built by `RadioGroup` from its `name` and each option's value, so the
	 * group's target is its first option -- GOV.UK sends a reader to the
	 * first control of a refused group, a <fieldset> not being focusable.
	 * The two textareas name their own, passed down to `LabeledField` so
	 * the anchor lands on the control rather than on a generated id.
	 */
	const MODE_NAME = 'website-mode';
	const modeFieldId = `${MODE_NAME}-own`;
	const ownUrlId = 'website-own-url';
	const targetByField: Record<string, string> = {
		mode: modeFieldId,
		ownUrl: ownUrlId,
		serviceDescription: 'serviceDescription-input',
		cancellationPolicy: 'cancellationPolicy-input'
	};
	// Field order, not object order: the summary is read top to bottom and
	// its entries have to match the order of the questions below it.
	const FIELD_ORDER = ['mode', 'ownUrl', 'serviceDescription', 'cancellationPolicy'];

	/*
	 * One array, built from the field errors that already existed here plus
	 * whatever the save refused for. The field keeps rendering its own
	 * message from the same `fieldErrors` record, so the two wordings are
	 * one string shown twice rather than two strings kept in step.
	 */
	const summaryErrors = $derived<FormError[]>([
		...FIELD_ORDER.flatMap((field) => {
			const message = fieldErrors[field];
			return message ? [{ message, targetId: targetByField[field] }] : [];
		}),
		// No target: a refused save is about the submission, not about a box
		// on the page.
		...(submitError ? [{ message: submitError }] : [])
	]);

	function answerErrors(): Record<string, string> {
		const errors: Record<string, string> = {};
		if (choice === '') {
			errors.mode = 'Choose how Clients will find you online';
		} else if (choice === 'own' && ownUrl.trim() === '') {
			errors.ownUrl = 'Enter the web address of your website or social profile';
		}
		return errors;
	}

	function factErrors(): Record<string, string> {
		const errors: Record<string, string> = {};
		if (serviceDescription.trim() === '') {
			errors.serviceDescription = 'Enter a description of what your Practice offers';
		} else if (descriptionRemaining < 0) {
			errors.serviceDescription = `Shorten this to ${MAX_FACT_LENGTH} characters or fewer`;
		}
		if (cancellationPolicy.trim() === '') {
			errors.cancellationPolicy = 'Enter your cancellation or refund policy';
		} else if (policyRemaining < 0) {
			errors.cancellationPolicy = `Shorten this to ${MAX_FACT_LENGTH} characters or fewer`;
		}
		return errors;
	}

	/* Declaring her own site is one step -- nothing is published under our
	   domain, so there is nothing to show her first. Publishing a page is
	   two, and this is where the first ends. */
	function handleContinue(event: SubmitEvent) {
		event.preventDefault();
		submitError = '';
		const isAskingFacts = step === 'facts' || isEditingFact;
		const errors = isAskingFacts ? factErrors() : answerErrors();
		fieldErrors = errors;
		if (Object.keys(errors).length > 0) {
			return;
		}
		if (choice === 'hosted') {
			goTo(isAskingFacts ? 'review' : 'facts');
			return;
		}
		void save();
	}

	/* Back from the check page goes to wherever its facts were asked: their
	   own page, or the one question a Change opened. */
	const factsStep = $derived(isEditingFact ? 'answers' : 'facts');

	async function save() {
		submitError = '';
		isSubmitting = true;
		try {
			/*
			 * Only the fields the chosen mode is about. The server keeps what
			 * the other mode wrote (00045's upsert COALESCEs), so sending them
			 * back buys nothing -- and it costs: a half-written page left over
			 * from a change of mind would be validated against the budget it
			 * has not met, and the 400 would name a box this screen is no
			 * longer showing. A button that silently does nothing is the one
			 * outcome worth designing out.
			 */
			const saved = await saveWebsite(
				apiFetchWithSession,
				page.params.practiceId!,
				choice === 'hosted'
					? { mode: 'hosted', serviceDescription, cancellationPolicy }
					: { mode: 'own', ownUrl }
			);
			site.set(saved);
			fieldErrors = {};
			onSaved();
			if (isFromGettingPaid) {
				await gotoWithOutcome(gettingPaidHref, websiteSavedMessage(saved.mode, isPracticeOwner));
				return;
			}
			goTo('saved');
		} catch (error_) {
			if (error_ instanceof WebsiteValidationError) {
				/* The server refused a field. Back to the questions, with its
				   message beside the input it is about -- a review screen
				   showing an error about a box that is not on it would be a
				   dead end. */
				fieldErrors = error_.fieldErrors;
				const isAboutFacts =
					'serviceDescription' in error_.fieldErrors || 'cancellationPolicy' in error_.fieldErrors;
				goTo(isAboutFacts ? factsStep : 'answers');
				return;
			}
			submitError = error_ instanceof Error ? error_.message : "We couldn't save your website. Try again.";
		} finally {
			isSubmitting = false;
		}
	}

	function reportedOn(iso: string): string {
		if (iso === '') {
			return '';
		}
		// An audit timestamp, an instant (website.FormatUpdatedAt), read
		// month first like every other date (#1958).
		return formatInstant(iso, session.timezone);
	}

	/* What Change opens (#2047): the one question its row is about, from
	   what is saved, so a change abandoned earlier is not carried in. */
	function change(fact?: Fact) {
		ownUrl = current!.ownUrl;
		serviceDescription = current!.serviceDescription;
		cancellationPolicy = current!.cancellationPolicy;
		choice = current!.mode === 'undeclared' ? '' : current!.mode;
		fieldErrors = {};
		submitError = '';
		editing = fact;
		goTo('answers');
	}

	/* Whether the hosted page is actually there (#443), as its row's
	   value. A page nothing has confirmed reads as "not confirmed yet",
	   never as a success, because the build can fail and report nothing. */
	function pageValue(saved: PracticeWebsite): string {
		if (saved.pageState === 'live') return saved.pageUrl;
		if (saved.pageState === 'failed') return "We couldn't load your page.";
		return "Being published. This usually takes a few minutes. We'll show it as live here once we've loaded it.";
	}

	/* The saved answers, one row each, and a Change on each row an Owner
	   or an Admin may change (#2047). The page's own address has no Change: it is made
	   from the Practice name, and is not an answer. */
	const answerRows = $derived.by((): AnswerRow[] => {
		if (!current || current.mode === 'undeclared') return [];
		const rows: AnswerRow[] =
			current.mode === 'own'
				? [
						{ label: 'How Clients find you', value: 'Your own website or social profile', changes: 'how Clients find you', change: 'mode' },
						{ label: 'Your page', value: current.ownUrl, href: current.ownUrl, changes: 'your page', change: 'ownUrl' }
					]
				: [
						{ label: 'How Clients find you', value: 'A page we publish for you', changes: 'how Clients find you', change: 'mode' },
						{
							label: 'Your page',
							value: pageValue(current),
							...(current.pageState === 'live' && { href: current.pageUrl })
						},
						{ label: 'Business name', value: practiceName, changes: 'the business name', change: 'name' },
						{ label: 'What you offer', value: current.serviceDescription, changes: 'what you offer', change: 'serviceDescription' },
						{ label: 'Cancellation policy', value: current.cancellationPolicy, changes: 'the cancellation policy', change: 'cancellationPolicy' }
					];
		// Anybody else reads the same rows with no Change at all (#1968).
		return canChangeWebsite ? rows : rows.map((row) => ({ ...row, changes: undefined }));
	});

	const singleQuestion = $derived(
		editing === undefined ? undefined : { ownUrl: ownWebsite, serviceDescription: descriptionFact, cancellationPolicy: policyFact }[editing]
	);
</script>

{#snippet howFound()}
	<RadioGroup
		legend="How will Clients and Stripe find you online?"
		name={MODE_NAME}
		options={[
			{ value: 'own', label: 'I have my own website or social profile' },
			{ value: 'hosted', label: 'Publish a page for me' }
		]}
		value={choice}
		onChange={(value: string) => (choice = value as Choice)}
		error={fieldErrors.mode}
	/>
{/snippet}

{#snippet ownWebsite()}
	<!--
		type="text", not type="url". The browser refuses to submit a form
		holding an invalid type="url" field, and "facebook.com/your-practice"
		is invalid to it -- which is exactly the address a solo doula types
		and exactly the one the server normalizes rather than rejects. A
		native refusal here would block the answer we want, in words we did
		not write. inputmode still asks a phone for the URL keyboard.
	-->
	<LabeledField
		id={ownUrlId}
		label="The web address of your website or social profile"
		hint="A Facebook page or an Instagram profile counts. For example, https://facebook.com/your-practice"
		error={fieldErrors.ownUrl}
	>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput
				{id}
				{describedBy}
				{invalid}
				inputmode="url"
				value={ownUrl}
				onInput={(value) => (ownUrl = value)}
			/>
		{/snippet}
	</LabeledField>
{/snippet}

<!--
	`LabeledField` + `Textarea`, since #468 made the count part of the atom.
	The two facts are the only fields in the application with a
	server-enforced maximum -- `website.MaxFactLength`, refused by the
	handler and again by 00045's CHECK -- which is why they are the only
	two that carry a counter at all.

	The ids stay caller-supplied, because the error summary above links to
	them by name.

	No maxlength. GOV.UK's research is that a hard cap silently truncates
	pasted text, so the count is allowed to go negative, turns red, and the
	submit is refused -- here and again in the handler, which is the
	boundary that can enforce it.
-->
{#snippet fact(
	name: string,
	label: string,
	hint: string,
	value: string,
	error: string,
	onInput: (next: string) => void
)}
	<LabeledField id="{name}-input" {label} {hint} error={error || undefined}>
		{#snippet children({ id, describedBy, invalid })}
			<Textarea {id} {describedBy} {invalid} {value} {onInput} rows={5} maxLength={MAX_FACT_LENGTH} />
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet hostedFacts()}
	{@render descriptionFact()}
	{@render policyFact()}
{/snippet}

{#snippet descriptionFact()}
	{@render fact(
		'serviceDescription',
		'What your Practice offers',
		'Stripe reads this to understand what Clients are paying for. Say what kind of support you provide and where you work.',
		serviceDescription,
		fieldErrors.serviceDescription ?? '',
		(next) => (serviceDescription = next)
	)}
{/snippet}

{#snippet policyFact()}
	{@render fact(
		'cancellationPolicy',
		'Your cancellation or refund policy',
		'What happens if a Client cancels, and whether any of what the Client paid comes back. Stripe requires this on your page.',
		cancellationPolicy,
		fieldErrors.cancellationPolicy ?? '',
		(next) => (cancellationPolicy = next)
	)}
{/snippet}

{#snippet intro()}
	<Text
		text="Stripe won't let you take payments until it can see you online. Tell us where yours is, or let us publish one for you."
	/>
{/snippet}

{#snippet errorSummary()}
	<ErrorSummary errors={summaryErrors} />
{/snippet}

{#snippet actions()}
	<Button
		type="submit"
		label={choice === 'hosted' ? 'Continue' : 'Save'}
		loading={isSubmitting}
	/>
	{#if step === 'facts'}
		<Button variant="secondary" label="Back" onClick={() => goTo('answers')} />
	{:else if current && current.mode !== 'undeclared'}
		<Button variant="secondary" label="Cancel" onClick={() => goTo('saved')} />
	{/if}
{/snippet}

{#snippet reviewIntro()}
	<Text
		text="This is what Clients and Stripe will see at your page. You can change any of it later."
	/>
{/snippet}

{#snippet reviewPage()}
	<SummaryList
		rows={[
			{ label: 'Business name', value: practiceName },
			{ label: 'What you offer', value: serviceDescription },
			{ label: 'Cancellation policy', value: cancellationPolicy }
		]}
	/>
{/snippet}

{#snippet reviewRest()}
	<!-- The page's contact is always an Owner (scripts/sync-practice-pages.ts). -->
	<Text
		text={isPracticeOwner
			? "Your page will also show how to reach you and a privacy statement. Those come from what you've already told us, so there is nothing more to write."
			: "Your page will also show a Practice Owner's name and email address, and a privacy statement. There is nothing more to write."}
	/>
{/snippet}

{#snippet reviewActions()}
	<Button label="Publish page" loading={isSubmitting} onClick={save} />
	<Button variant="secondary" label="Back" onClick={() => goTo(factsStep)} />
{/snippet}

<!--
	The saved step's blocks, one fieldset each so each sits a group apart.
	A block with nothing to say renders nothing, and `FormPage` draws no
	gap for it (#2020).
-->
{#snippet savedFailure()}
	{#if current?.mode !== 'undeclared' && current?.pageState === 'failed'}
		<Notice
			variant="error"
			message={`We couldn't load your page: ${current.pageCheckDetail}. Change an answer below and publish it again. If it keeps failing, tell us. Stripe won't let you take payments while your page shows nothing.`}
		/>
	{/if}
{/snippet}

{#snippet savedAnswers()}
	{#if current?.mode === 'undeclared'}
		<!-- Reached only by a Doula (onMount above): an Owner or an
		     Admin with no answer is on the questions instead. -->
		<Text text="Not answered yet. A Practice Owner or Admin answers this before Stripe can be connected." />
	{:else}
		<SummaryList rows={answerRows}>
			{#snippet value(row)}
				{#if row.href}<Link href={row.href} label={row.value} />{:else}{row.value}{/if}
			{/snippet}
			{#snippet action(row, describedBy)}
				{#if row.change === 'name'}
					<Link
						href={resolve('/practices/[practiceId]/settings/name', { practiceId: page.params.practiceId! })}
						label="Change"
						{describedBy}
					/>
				{:else}
					<Button
						variant="link"
						label="Change"
						{describedBy}
						onClick={() => change(row.change === 'mode' || row.change === 'name' ? undefined : row.change)}
					/>
				{/if}
			{/snippet}
		</SummaryList>
	{/if}
{/snippet}

<!-- How this came to say what it says: who last wrote it, and when. A
     Practice with more than one Owner or Admin has more than one person who
     could have. -->
{#snippet savedBy()}
	{#if current?.updatedAt}
		<Text
			step="meta"
			tone="muted"
			text={`Last changed by ${current.updatedBy} on ${reportedOn(current.updatedAt)}`}
		/>
	{/if}
{/snippet}

<!-- Under the answers an Owner or an Admin has a Change on (#1971): the
     name and timezone screens' shape for a fact a reader cannot change. A
     Doula only ever reaches the saved step (onMount above), so this is
     the one place it goes. -->
{#snippet ownerOrAdminOnly()}
	{#if !canChangeWebsite}
		<Notice
			variant="info"
			message="Only a Practice Owner or Admin can change this. Ask one of them if it needs updating."
		/>
	{/if}
{/snippet}

{#if current}
	{#if step === 'answers'}
		<!-- `novalidate`: this page refuses the submit and says so once, at
		     the top, rather than the browser stopping at the first empty
		     field (#467). -->
		<!-- typed-work:ignore: `keepsAnswers` keeps every step. -->
		<!-- stacked-form:ignore: #1108 -- this form wraps a Template. `FormPage` stacks each fieldset's content itself, so the `<form>` here owns the submit and arranges nothing; a `StackedForm` would put a second, empty stack around one child. -->
		<form onsubmit={handleContinue} novalidate>
			<FormPage
				title="Website"
				isTitleFocused={hasMoved}
				{intro}
				errorSummary={summaryErrors.length > 0 ? errorSummary : undefined}
				fieldsets={singleQuestion
					? [{ content: singleQuestion }]
					: (choice === 'own'
						? [{ content: howFound }, { content: ownWebsite }]
						: [{ content: howFound }])}
				{actions}
			/>
		</form>
	{:else if step === 'facts'}
		<!-- stacked-form:ignore: #1108 -- this form wraps a Template, as the questions' form above does. -->
		<form onsubmit={handleContinue} novalidate>
			<FormPage
				title="What your page will say"
				isTitleFocused={hasMoved}
				errorSummary={summaryErrors.length > 0 ? errorSummary : undefined}
				fieldsets={[{ content: hostedFacts }]}
				{actions}
			/>
		</form>
	{:else if step === 'review'}
		<FormPage
			title="Check your page before you publish it"
			isTitleFocused
			intro={reviewIntro}
			errorSummary={summaryErrors.length > 0 ? errorSummary : undefined}
			fieldsets={[{ content: reviewPage }, { content: reviewRest }]}
			actions={reviewActions}
		/>
	{:else}
		<FormPage
			title="Website"
			isTitleFocused={hasMoved}
			fieldsets={[
				{ content: savedFailure },
				{ content: savedAnswers },
				{ content: savedBy },
				{ content: ownerOrAdminOnly }
			]}
		/>
	{/if}
{:else}
	<FormPage title="Website" read={site.frame('Loading your website settings')} fieldsets={[]} />
{/if}
