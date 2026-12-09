<script lang="ts">
	/**
	 * The Engagement view's Offers section (#317): who has been offered
	 * this work and what each of them said, plus the form that makes a new
	 * Offer -- to a Doula who is already at the Practice, or to an email
	 * address, which invites her and puts the job in front of her at once.
	 *
	 * The four decidable facts are typed here, not derived: an Offer is a
	 * copy taken at send time, and the Client's first initial is pre-filled
	 * from the Engagement only as a convenience -- what is sent is what the
	 * sender saw.
	 *
	 * onCreate and onWithdraw own the API calls and the resulting state
	 * change; this component reports what was typed and shows what either
	 * callback throws.
	 */
	import { untrack } from 'svelte';
	import { formatFee, isOpen, offerStateLabels, offerStateVariants, type NewOffer, type Offer } from '#lib/offer.js';
	import { emailFormatError, type FormError } from '#lib/formErrors.js';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import { formatCalendarDay, formatCalendarDayThisYear, formatInstant } from '#lib/dates.js';
	import { proto } from '#lib/prototype3026.svelte.js';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Dialog from '#lib/components/molecules/Dialog.svelte';
	import { isDoulaSelect } from '#lib/engagementRequest.js';
	import Select from '#lib/components/atoms/Select.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import DataTable, { type DataTableView } from '#lib/components/organisms/DataTable.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';

	let {
		offers,
		timeZone,
		doulas,
		clientName = '',
		dueDate: engagementDueDate = '',
		onCreate,
		onWithdraw,
		createRefusal,
		isFormOpen = $bindable(false)
	}: {
		/** Whether the form for a new Offer is open (#2004). Closed by
		 * default, so the Offers are read first; the section's own opener
		 * and Cancel change it. */
		isFormOpen?: boolean;
		offers: Offer[];
		/**
		The Practice's zone, which reads when each Offer was made.
		*/
		timeZone: string;
		/** The Doulas this Offer can go to, for the "someone already here"
		 * target. employmentType decides whether a fee is required. An
		 * empty list is a fact -- nobody is there to pick -- and `undefined`
		 * is the roster that could not be read, which is not the same
		 * thing and is not said in the same words (#1432). */
		doulas: { staffId: string; name: string; employmentType: string }[] | undefined;
		/** The Client's full name, from which the Offer's first-initial
		 * field is seeded. Not an initial: an Offer carries only an
		 * initial (ADR-0017), but the seed for it is the name the
		 * Engagement already holds, and a prop asking for an initial that
		 * is handed a whole name reads as a bug. */
		clientName?: string;
		/** The due date the Engagement holds, as YYYY-MM-DD, or empty where
		 * it holds none (#2230). It seeds the form's own due date, as the
		 * name seeds the initial: the Engagement already knows it, and the
		 * sender should not type it again. */
		dueDate?: string;
		onCreate: (offer: NewOffer) => Promise<void>;
		onWithdraw: (offerId: string) => Promise<void>;
		/** Why no Offer can be made for this Client at all, such as an
		 * erasure. It stands in place of every control that opens the form. */
		createRefusal?: string;
	} = $props();

	// What was last chosen, not what the form acts on: `answer` below is,
	// because an empty roster leaves "email" as the only answer whatever
	// this holds (#1432). Nothing is chosen when the form opens (#1914,
	// ADR-0055): which follow-up question is asked first is the sender's
	// to decide, not the form's.
	let target = $state<'staff' | 'email' | undefined>();
	let staffId = $state('');
	let email = $state('');
	let feeDollars = $state('');
	let terms = $state('');
	// Pre-filled from the Client's name once, then hers to change -- hence
	// untrack: the row holds what was actually sent, so this is a
	// convenience at first render, not a binding to the Engagement.
	let initial = $state(untrack(() => clientName).slice(0, 1));
	let clientArea = $state('');
	let dueDate = $state(untrack(() => engagementDueDate));
	let withdrawError = $state('');

	// #1228: five of this form's controls carried `required`, the only
	// refusal it had -- StackedForm's `novalidate` (ADR-0021) takes that
	// away, so every one of them (plus the "Doula" radio pick, which
	// carried no browser check of its own to lose) is checked here first.
	const targetGroupName = 'offer-target';
	const doulaGroupName = 'offer-doula';
	const emailFieldId = 'offer-email';
	const feeFieldId = 'offer-fee';
	const initialFieldId = 'offer-initial';
	const areaFieldId = 'offer-area';
	const dueDateFieldId = 'offer-due-date';

	// #1432: "Someone already at this Practice" is a question only while
	// there is somebody to pick. With nobody -- a Practice with no Doula,
	// or (since #1598 took the sender out of the list) a solo Owner whose
	// only Doula is the person at the screen -- the form has one answer
	// left, so it does not ask: GOV.UK's radios are for a choice, and an
	// option with nothing behind it is a refusal waiting for a submit.
	const roster = $derived(doulas ?? []);
	const firstDoula = $derived(roster[0]);

	// What the form acts on: "email" whenever there is nobody to pick, and
	// otherwise the sender's own answer, which is `undefined` until she
	// gives one. Unanswered, neither follow-up question is drawn.
	const answer = $derived(firstDoula === undefined ? 'email' : target);

	// "Offer this work to"'s refusal points at its first option, GOV.UK's
	// rule for a group. Only reached while the question is on the page.
	const targetFieldId = radioFieldId(targetGroupName, 'staff');

	// The Doula question's own target for a refusal -- its first option's
	// id, the string RadioGroup itself builds -- and `undefined` whenever
	// that question is not on the page: nobody to pick, or "someone new"
	// chosen, or nothing chosen yet. One value answers both "is the
	// question asked" and "where does its refusal point", so a refusal
	// cannot be given an id that no element carries, which is what an id
	// built from an empty roster was.
	const isDoulaSelectShown = $derived(isDoulaSelect(roster));
	const doulaFieldId = $derived.by(() => {
		if (firstDoula === undefined || answer !== 'staff') return;
		return isDoulaSelectShown ? doulaGroupName : radioFieldId(doulaGroupName, firstDoula.staffId);
	});
	const isByEmail = $derived(answer === 'email');

	// Which employment type the fee rule is read against: her own
	// Membership for a Doula already here, and always contractor for an
	// email address, since that is what the Invitation joins her as. With
	// no answer yet there is no type, so no fee is asked.
	const selectedType = $derived(
		isByEmail ? 'contractor' : (roster.find((d) => d.staffId === staffId)?.employmentType ?? '')
	);
	const isFeeRequired = $derived(selectedType === 'contractor');

	const offerSubmission = new FormSubmission();

	async function handleCreate(event: SubmitEvent) {
		event.preventDefault();
		await offerSubmission.run(async () => {
			const errors: FormError[] = [];

			if (answer === undefined) {
				errors.push({ message: 'Select who to offer this work to', targetId: targetFieldId });
			} else if (doulaFieldId !== undefined) {
				if (!staffId) errors.push({ message: 'Select a Doula', targetId: doulaFieldId });
			} else if (email.trim() === '') {
				errors.push({ message: 'Enter an email address', targetId: emailFieldId });
			} else {
				const formatError = emailFormatError(email.trim());
				if (formatError) errors.push({ message: formatError, targetId: emailFieldId });
			}

			// Checked here, not after the three facts below: the summary
			// lists its entries in the order the fields are on the page
			// (GOV.UK's error summary), and the fee is the second field.
			let amountCents: number | undefined;
			if (isFeeRequired) {
				if (feeDollars.trim() === '') {
					errors.push({ message: 'Enter a fee', targetId: feeFieldId });
				} else {
					const dollars = Number(feeDollars);
					if (!Number.isFinite(dollars) || dollars <= 0) {
						errors.push({ message: 'Enter a fee greater than zero', targetId: feeFieldId });
					} else {
						amountCents = Math.round(dollars * 100);
					}
				}
			}

			if (initial.trim() === '') {
				errors.push({ message: "Enter the Client's first initial", targetId: initialFieldId });
			}
			if (clientArea.trim() === '') {
				errors.push({ message: 'Enter the general area', targetId: areaFieldId });
			}
			if (dueDate === '') {
				errors.push({ message: 'Enter the due date', targetId: dueDateFieldId });
			}

			if (errors.length > 0) return errors;

			const offer: NewOffer = {
				clientFirstInitial: initial,
				clientArea,
				dueDate,
				terms: terms || undefined
			};
			if (isByEmail) {
				offer.email = email;
			} else {
				offer.staffId = staffId;
			}
			if (amountCents !== undefined) offer.amountCents = amountCents;

			await onCreate(offer);
			// The refusals above leave a Doula chosen on this path.
			sentMessage = `Offer sent to ${isByEmail ? email : roster.find((d) => d.staffId === staffId)!.name}.`;
			isFormOpen = false;
			// Blank again for the next Offer, with nothing chosen: not the
			// last answer, and not a default (#1914). The due date goes back
			// to the one the Engagement holds (#2230).
			target = undefined;
			staffId = '';
			email = '';
			feeDollars = '';
			terms = '';
			clientArea = '';
			dueDate = engagementDueDate;
		}, orThrownMessage);
	}

	/*
	 * #2004: the Offers are rows of facts, and the form appears only when
	 * asked, from one secondary opener -- the record-page pattern
	 * (govuk-alignment.md, "Sections of a record page"). A send closes it
	 * and says who was offered the work, in a status that takes focus,
	 * because the button pressed went with the form.
	 */
	let sentMessage = $state('');
	// #2103: Cancel hands focus back to the opener, which is drawn again
	// once the form has gone. Only Cancel sets it: a send's status takes
	// focus instead.
	let isOpenerRefocused = $state(false);

	function openForm() {
		sentMessage = '';
		isOpenerRefocused = false;
		isFormOpen = true;
	}

	function cancelForm() {
		offerSubmission.errors = [];
		isOpenerRefocused = true;
		isFormOpen = false;
	}

	// #2755: how many Offers are open and when the latest went out.
	let shownOfferId = $state(untrack(() => offers.find((offer) => isOpen(offer))?.offerId ?? ''));
	const rowsColumns = $derived([
		{ label: 'Doula', accessor: (offer: Offer) => offer.targetName || offer.targetAddress || '' },
		{ label: 'Offered', accessor: (offer: Offer) => formatCalendarDayThisYear(offer.offeredAt.slice(0, 10), timeZone) },
		{ label: 'Fee', accessor: (offer: Offer) => formatFee(offer.amountCents), numeric: true },
		{ label: 'Answer', accessor: (offer: Offer) => offerStateLabels[offer.state], content: offerAnswer },
		{ label: 'Answered', accessor: (offer: Offer) => (offer.decidedAt ? formatCalendarDayThisYear(offer.decidedAt.slice(0, 10), timeZone) : '') }
	]);
	const offerStateLine = $derived.by(() => {
		const open = offers.filter((offer) => isOpen(offer));
		if (open.length === 0) return 'No Offer is open.';
		const latest = open.map((offer) => offer.offeredAt).toSorted((a, b) => b.localeCompare(a))[0];
		return `${open.length} ${open.length === 1 ? 'Offer' : 'Offers'} open, sent ${formatInstant(latest, timeZone)}.`;
	});

	const offerColumns = [
		{ label: 'Doula', accessor: (offer: Offer) => offer.targetName || offer.targetAddress || '' },
		{ label: 'Offered', accessor: (offer: Offer) => formatInstant(offer.offeredAt, timeZone) },
		{ label: 'Fee', accessor: (offer: Offer) => formatFee(offer.amountCents) },
		{ label: 'Answer', accessor: (offer: Offer) => offerStateLabels[offer.state], content: offerAnswer }
	];

	async function handleWithdraw(offerId: string) {
		withdrawError = '';
		try {
			await onWithdraw(offerId);
		} catch (error_) {
			withdrawError = error_ instanceof Error ? error_.message : 'We could not withdraw the Offer.';
		}
	}
</script>

{#snippet offerAnswer(offer: Offer)}
	<Badge label={offerStateLabels[offer.state]} variant={offerStateVariants[offer.state]} />
{/snippet}

{#snippet offerActions(offer: Offer, view: DataTableView)}
	{#if isOpen(offer)}
		<Button
			label="Withdraw"
			variant="secondary"
			size="sm"
			describedBy="{view}-offer-{offer.offerId}-withdraw-name"
			onClick={() => handleWithdraw(offer.offerId)}
		/>
		<span class="visually-hidden" id="{view}-offer-{offer.offerId}-withdraw-name"
			>{offer.targetName || offer.targetAddress}</span
		>
	{/if}
{/snippet}

<!--
	#2004: one row per Offer, its answer a Badge and its Withdraw the row's
	own, in place of a list item holding a control (#2017).
-->
{#snippet offerCaret(offer: Offer, view: DataTableView)}
	<span class="turn" class:up={shownOfferId === offer.offerId} title="Details">
		<Button
			label="Details"
			icon="caret-down"
			iconOnly
			variant="bare"
			size="lg"
			expanded={shownOfferId === offer.offerId}
			describedBy="{view}-offer-{offer.offerId}-name"
			onClick={() => (shownOfferId = shownOfferId === offer.offerId ? '' : offer.offerId)}
		/>
	</span>
	<span class="visually-hidden" id="{view}-offer-{offer.offerId}-name">{offer.targetName || offer.targetAddress}</span>
{/snippet}

{#snippet offerMore(offer: Offer)}
	<div class="more">
		<dl>
			<div><dt>Told</dt><dd>{offer.clientFirstInitial}. in {offer.clientArea}, due {formatCalendarDay(offer.dueDate)}</dd></div>
			{#if offer.terms}<div><dt>Terms</dt><dd>{offer.terms}</dd></div>{/if}
			{#if isOpen(offer)}<div><dt>Expires</dt><dd>{formatInstant(offer.expiresAt, timeZone)}</dd></div>{/if}
		</dl>
		{#if isOpen(offer)}
			<Button label="Withdraw this Offer" variant="secondary" size="sm" onClick={() => handleWithdraw(offer.offerId)} />
		{/if}
	</div>
{/snippet}

{#snippet offerEntry(offer: Offer)}
	<li class="entry">
		<div class="head"><strong>{offer.targetName || offer.targetAddress}</strong>{@render offerAnswer(offer)}</div>
		<p>
			{formatFee(offer.amountCents)} · Offered {formatCalendarDayThisYear(offer.offeredAt.slice(0, 10), timeZone)}
			· {offer.decidedAt ? `Answered ${formatCalendarDayThisYear(offer.decidedAt.slice(0, 10), timeZone)}` : `Expires ${formatCalendarDayThisYear(offer.expiresAt.slice(0, 10), timeZone)}`}
		</p>
		{#if offer.terms}<p class="quiet">{offer.terms}</p>{/if}
		{#if isOpen(offer)}
			<Button label="Withdraw this Offer" variant="secondary" size="sm" onClick={() => handleWithdraw(offer.offerId)} />
		{/if}
	</li>
{/snippet}

{#if proto.offers !== 'built'}
	<div class="offers frame">
		<div class="top">
			<Text text={offers.length > 0 ? offerStateLine : 'Nobody has been offered this work yet.'} />
			{#if !createRefusal}
				<Button label="Offer this work" variant={offers.length > 0 ? 'secondary' : 'primary'} onClick={openForm} focusOnAppearing={isOpenerRefocused} />
			{/if}
		</div>
		{#snippet when(offer: Offer)}
			<ul class="facts">
				<li><Icon name="calendar-blank" size={20} /><span>Offered <b>{formatCalendarDayThisYear(offer.offeredAt.slice(0, 10), timeZone)}</b></span></li>
				{#if offer.decidedAt}
					<li><Icon name="clock-counter-clockwise" size={20} /><span>Answered <b>{formatCalendarDayThisYear(offer.decidedAt.slice(0, 10), timeZone)}</b></span></li>
				{:else}
					<li><Icon name="clock-counter-clockwise" size={20} /><span>Expires <b>{formatCalendarDayThisYear(offer.expiresAt.slice(0, 10), timeZone)}</b></span></li>
				{/if}
			</ul>
		{/snippet}
		{#snippet terms(offer: Offer)}
			{#if offer.terms}<details><summary><Icon name="file-text" size={20} /> Terms</summary><p>{offer.terms}</p></details>{/if}
		{/snippet}
		{#snippet withdraw(offer: Offer)}
			{#if isOpen(offer)}<Button label="Withdraw" variant="secondary" size="sm" onClick={() => handleWithdraw(offer.offerId)} />{/if}
		{/snippet}
		{#if offers.length > 0 && proto.offers === 'wide'}
			<ul class="cards one">
				{#each offers as offer (offer.offerId)}
					<li class="card wide" class:live={isOpen(offer)}>
						<div class="who-col">
							<strong class="big">{offer.targetName || offer.targetAddress}</strong>
							{@render offerAnswer(offer)}
						</div>
						<div class="when-col">{@render when(offer)}{@render terms(offer)}</div>
						<div class="fee-col">
							<span class="quiet">Fee</span>
							<span class="huge">{formatFee(offer.amountCents)}</span>
							{@render withdraw(offer)}
						</div>
					</li>
				{/each}
			</ul>
		{:else if offers.length > 0 && proto.offers === 'band'}
			<ul class="cards">
				{#each offers as offer (offer.offerId)}
					<li class="card banded {offerStateVariants[offer.state]}">
						<p class="band">
							<Icon name={offer.state === 'accepted' ? 'check' : offer.state === 'offered' ? 'clock-counter-clockwise' : 'x'} size={20} />
							<strong>{offerStateLabels[offer.state]}</strong>
							<span>{offer.decidedAt ? formatCalendarDayThisYear(offer.decidedAt.slice(0, 10), timeZone) : `until ${formatCalendarDayThisYear(offer.expiresAt.slice(0, 10), timeZone)}`}</span>
						</p>
						<div class="body">
							<strong class="big">{offer.targetName || offer.targetAddress}</strong>
							<p class="pair"><span class="huge">{formatFee(offer.amountCents)}</span><span class="quiet">offered {formatCalendarDayThisYear(offer.offeredAt.slice(0, 10), timeZone)}</span></p>
							{@render terms(offer)}
							{#if isOpen(offer)}<div class="foot">{@render withdraw(offer)}</div>{/if}
						</div>
					</li>
				{/each}
			</ul>
		{:else if offers.length > 0 && proto.offers === 'lead'}
			<ul class="cards">
				{#each offers as offer (offer.offerId)}
					<li class="card" class:live={isOpen(offer)}>
						<div class="lead-row">
							<strong class="big">{offer.targetName || offer.targetAddress}</strong>
							<span class="huge">{formatFee(offer.amountCents)}</span>
						</div>
						<div class="lead-row">{@render offerAnswer(offer)}{@render withdraw(offer)}</div>
						<div class="rule">{@render when(offer)}{@render terms(offer)}</div>
					</li>
				{/each}
			</ul>
		{:else if offers.length > 0 && proto.offers === 'cards'}
			<ul class="cards">
				{#each offers as offer (offer.offerId)}
					<li class="card" class:live={isOpen(offer)}>
						<div class="card-top">
							<strong class="name">{offer.targetName || offer.targetAddress}</strong>
							{@render offerAnswer(offer)}
						</div>
						<p class="sum"><Icon name="hand-coins" size={20} /><span>{formatFee(offer.amountCents)}</span></p>
						<ul class="facts">
							<li><Icon name="calendar-blank" size={20} /><span>Offered <b>{formatCalendarDayThisYear(offer.offeredAt.slice(0, 10), timeZone)}</b></span></li>
							{#if offer.decidedAt}
								<li><Icon name={offer.state === 'accepted' ? 'check' : 'x'} size={20} /><span>Answered <b>{formatCalendarDayThisYear(offer.decidedAt.slice(0, 10), timeZone)}</b></span></li>
							{:else}
								<li><Icon name="clock-counter-clockwise" size={20} /><span>Expires <b>{formatCalendarDayThisYear(offer.expiresAt.slice(0, 10), timeZone)}</b></span></li>
							{/if}
						</ul>
						{#if offer.terms}<details><summary><Icon name="file-text" size={20} /> Terms</summary><p>{offer.terms}</p></details>{/if}
						{#if isOpen(offer)}
							<div class="foot"><Button label="Withdraw this Offer" variant="secondary" size="sm" onClick={() => handleWithdraw(offer.offerId)} /></div>
						{/if}
					</li>
				{/each}
			</ul>
		{:else if offers.length > 0 && proto.offers === 'strip'}
			<ul class="entries">
				{#each offers as offer (offer.offerId)}
					<li class="entry">
						<div class="head wide">
							<span class="head"><strong>{offer.targetName || offer.targetAddress}</strong>{@render offerAnswer(offer)}</span>
							{#if isOpen(offer)}<Button label="Withdraw" variant="secondary" size="sm" onClick={() => handleWithdraw(offer.offerId)} />{/if}
						</div>
						<dl class="mini">
							<div><dt>Fee</dt><dd>{formatFee(offer.amountCents)}</dd></div>
							<div><dt>Offered</dt><dd>{formatCalendarDayThisYear(offer.offeredAt.slice(0, 10), timeZone)}</dd></div>
							{#if offer.decidedAt}
								<div><dt>Answered</dt><dd>{formatCalendarDayThisYear(offer.decidedAt.slice(0, 10), timeZone)}</dd></div>
							{:else}
								<div><dt>Expires</dt><dd>{formatCalendarDayThisYear(offer.expiresAt.slice(0, 10), timeZone)}</dd></div>
							{/if}
						</dl>
						{#if offer.terms}<details><summary>Terms</summary><p>{offer.terms}</p></details>{/if}
					</li>
				{/each}
			</ul>
		{:else if offers.length > 0 && proto.offers === 'groups'}
			{#each ['offered', 'accepted', 'declined', 'withdrawn', 'superseded', 'expired'] as const as state (state)}
				{@const group = offers.filter((offer) => offer.state === state)}
				{#if group.length > 0}
					<section class="group">
						<h3>{offerStateLabels[state]}</h3>
						<ul class="before">
							{#each group as offer (offer.offerId)}
								<li>
									<span class="who"><strong>{offer.targetName || offer.targetAddress}</strong></span>
									<span class="fee">{formatFee(offer.amountCents)}</span>
									<span class="quiet when">Offered {formatCalendarDayThisYear(offer.offeredAt.slice(0, 10), timeZone)}{offer.decidedAt ? `, answered ${formatCalendarDayThisYear(offer.decidedAt.slice(0, 10), timeZone)}` : `, expires ${formatCalendarDayThisYear(offer.expiresAt.slice(0, 10), timeZone)}`}</span>
									<span class="act">{#if isOpen(offer)}<Button label="Withdraw" variant="secondary" size="sm" onClick={() => handleWithdraw(offer.offerId)} />{/if}</span>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			{/each}
		{:else if offers.length > 0 && proto.offers === 'list'}
			<ul class="entries">{#each offers as offer (offer.offerId)}{@render offerEntry(offer)}{/each}</ul>
		{:else if offers.length > 0 && proto.offers === 'story'}
			<ul class="entries">{#each offers.filter((offer) => isOpen(offer)) as offer (offer.offerId)}{@render offerEntry(offer)}{/each}</ul>
			{#if offers.some((offer) => !isOpen(offer))}
				<ul class="before">
					{#each offers.filter((offer) => !isOpen(offer)) as offer (offer.offerId)}
						<li>
							<span><strong>{offer.targetName || offer.targetAddress}</strong> {offerStateLabels[offer.state].toLowerCase()}{offer.decidedAt ? ` ${formatCalendarDayThisYear(offer.decidedAt.slice(0, 10), timeZone)}` : ''}</span>
							<span class="quiet">{formatFee(offer.amountCents)}, offered {formatCalendarDayThisYear(offer.offeredAt.slice(0, 10), timeZone)}</span>
						</li>
					{/each}
				</ul>
			{/if}
		{:else if offers.length > 0}
			<DataTable
				columns={rowsColumns}
				rows={offers}
				rowActions={{ label: 'Details', content: offerCaret }}
				rowDetail={{ isOpen: (offer) => offer.offerId === shownOfferId, content: offerMore }}
				emptyMessage=""
			/>
		{/if}
		<!-- jscpd:ignore-start -- a throwaway prototype branch, never merged -->
		{#if withdrawError}<Notice message={withdrawError} variant="error" />{/if}
		{#if sentMessage}<Notice variant="status" message={sentMessage} isFocusedOnAppear />{/if}
		{#if createRefusal}<Notice variant="info" message={createRefusal} />{/if}
		<!-- jscpd:ignore-end -->
	</div>
{:else}
{#if offers.length > 0}
	<!-- #2755: the section's first line. -->
	<Text text={offerStateLine} />
{/if}
<DataTable
	columns={offerColumns}
	rows={offers}
	rowActions={offers.some((offer) => isOpen(offer)) ? { label: 'Actions', content: offerActions } : undefined}
	emptyMessage="Nobody has been offered this work yet."
	emptyAction={isFormOpen || createRefusal
		? undefined
		: { label: 'Offer this work', onClick: openForm, focusOnAppearing: isOpenerRefocused }}
/>

{#if withdrawError}
	<Notice message={withdrawError} variant="error" />
{/if}

{#if sentMessage}
	<Notice variant="status" message={sentMessage} isFocusedOnAppear />
{/if}

{#if createRefusal}
	<Notice variant="info" message={createRefusal} />
{/if}

{#if offers.length > 0 && !isFormOpen && !createRefusal}
	<div>
		<Button label="Offer this work" variant="secondary" onClick={openForm} focusOnAppearing={isOpenerRefocused} />
	</div>
{/if}

{/if}

{#snippet offerForm()}
	<StackedForm onSubmit={handleCreate}>
		<Heading level={3} text="Offer this work" focusOnAppearing />
		{#if offerSubmission.errors.length > 0}
			<ErrorSummary errors={offerSubmission.errors} />
		{/if}
		{#if doulas === undefined}
			<!-- The section's one line of context (#2023): it says why the form
			     below asks only for an email address. -->
			<p>We could not load who is at this Practice. Offer this work by email, or reload the page to choose someone here.</p>
		{:else if firstDoula === undefined}
			<!-- True for a Practice with no Doula, and for a reader who is its
			     only Doula, whom the Engagement page leaves out (#1598): the words
			     say nothing about whether the person at the screen is a Doula. -->
			<p>There is no one at this Practice to offer this work to, so offer it by email.</p>
		{:else}
			<RadioGroup
				legend="Offer this work to"
				isInline={proto.offers !== 'built'}
				name={targetGroupName}
				options={[
					{ value: 'staff', label: 'Someone already at this Practice' },
					{ value: 'email', label: 'Someone new, by email' }
				]}
				value={target}
				onChange={(value) => (target = value)}
				error={offerSubmission.errorFor(targetFieldId)}
			/>
		{/if}

		<!-- With nothing chosen yet, neither follow-up question is asked. -->
		{#if doulaFieldId !== undefined && isDoulaSelectShown}
			<!-- #2569: past DOULA_RADIOS_MAX, a select, as on Start work. -->
			<LabeledField id={doulaFieldId} label="Doula" error={offerSubmission.errorFor(doulaFieldId)}>
				{#snippet children({ id, describedBy, invalid })}
					<Select
						{id}
						{describedBy}
						{invalid}
						options={roster.map((doula) => ({ value: doula.staffId, label: doula.name }))}
						placeholder="Choose a Doula"
						value={staffId}
						onChange={(value: string) => (staffId = value)}
					/>
				{/snippet}
			</LabeledField>
		{:else if doulaFieldId !== undefined}
			<RadioGroup
				legend="Doula"
				name={doulaGroupName}
				options={roster.map((doula) => ({ value: doula.staffId, label: doula.name }))}
				value={staffId}
				onChange={(value) => (staffId = value)}
				error={offerSubmission.errorFor(doulaFieldId)}
			/>
		{:else if isByEmail}
			<LabeledField id={emailFieldId} label="Email address" error={offerSubmission.errorFor(emailFieldId)}>
				{#snippet children({ id, describedBy, invalid })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						type="email"
						value={email}
						onInput={(value) => (email = value)}
						required
					/>
				{/snippet}
			</LabeledField>
		{/if}

		{#if isFeeRequired}
			<!--
				Widths (#1216): a fee to the cent ("2500.00") is seven characters,
				so GOV.UK's 10-character step, after a "$" that the label's "(USD)"
				says again for a screen reader; one letter at the smallest step; an
				area is a town's name, so GOV.UK's 20; the due date sizes to its
				own control.

				The hint says why there is a fee at all, and only on the email
				path: a roster doula who is a contractor already knows (#2023).
			-->
			<LabeledField
				id={feeFieldId}
				label="Fee (USD)"
				hint={isByEmail ? 'Someone you invite by email joins as a contractor, so this Offer pays a fee.' : undefined}
				error={offerSubmission.errorFor(feeFieldId)}
				width={10}
			>
				{#snippet children({ id, describedBy, invalid, width })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						{width}
						prefix="$"
						type="number"
						step={0.01}
						value={feeDollars}
						onInput={(value) => (feeDollars = value)}
						required
					/>
				{/snippet}
			</LabeledField>
		{/if}

		<div class="line">
		<LabeledField
			id={initialFieldId}
			label="Client's first initial"
			error={offerSubmission.errorFor(initialFieldId)}
			width={2}
		>
			{#snippet children({ id, describedBy, invalid, width })}
				<TextInput
					{id}
					{describedBy}
					{invalid}
					{width}
					maxlength={1}
					value={initial}
					onInput={(value) => (initial = value)}
					required
				/>
			{/snippet}
		</LabeledField>
		<LabeledField id={areaFieldId} label="General area" error={offerSubmission.errorFor(areaFieldId)} width={20}>
			{#snippet children({ id, describedBy, invalid, width })}
				<TextInput
					{id}
					{describedBy}
					{invalid}
					{width}
					value={clientArea}
					onInput={(value) => (clientArea = value)}
					required
				/>
			{/snippet}
		</LabeledField>
		<LabeledField id={dueDateFieldId} label="Due date" error={offerSubmission.errorFor(dueDateFieldId)}>
			{#snippet children({ id, describedBy, invalid })}
				<TextInput {id} {describedBy} {invalid} type="date" value={dueDate} onInput={(value) => (dueDate = value)} required />
			{/snippet}
		</LabeledField>
		</div>
		<LabeledField label="Terms">
			{#snippet children({ id, describedBy, invalid })}
				<Textarea {id} {describedBy} {invalid} value={terms} onInput={(next) => (terms = next)} />
			{/snippet}
		</LabeledField>

		<cluster-l space="var(--space-3)">
			<Button label="Send Offer" type="submit" loading={offerSubmission.isSubmitting} />
			<Button label="Cancel" variant="secondary" onClick={cancelForm} />
		</cluster-l>
	</StackedForm>
{/snippet}

{#if proto.offers !== 'built'}
	<Dialog bind:open={() => isFormOpen && !createRefusal, (isShown) => { if (!isShown) cancelForm(); }} label="Offer this work">
		<div class="in-dialog">{@render offerForm()}</div>
	</Dialog>
{:else if isFormOpen && !createRefusal}
	{@render offerForm()}
{/if}

<style>
	.offers {
		display: grid;
		gap: var(--space-4);
	}

	.top {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3) var(--space-6);
		align-items: center;
		justify-content: space-between;
	}

	.offers :global(table) {
		inline-size: 100%;
	}

	.offers :global(th:last-child) {
		text-align: end;
	}

	.offers :global(td:last-child) {
		text-align: end;
	}

	.offers :global(tr.row-detail > td),
	.offers :global(.record-detail) {
		padding: var(--space-4);
		background-color: var(--color-surface-container);
	}

	.head.wide {
		inline-size: 100%;
		justify-content: space-between;
	}

	.mini {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-8);
	}

	.mini div {
		display: grid;
		grid-template-columns: none;
		gap: 0;
	}

	.mini dd {
		font-variant-numeric: tabular-nums;
	}

	details p {
		margin-block: var(--space-2) 0;
		max-inline-size: var(--measure);
	}

	summary {
		color: var(--color-on-surface-variant);
		cursor: pointer;
	}

	.group {
		display: grid;
		gap: var(--space-1);
	}

	.group h3 {
		margin: 0;
		font-size: var(--text-body-size);
		font-weight: 600;
		color: var(--color-on-surface-variant);
	}

	.group li {
		align-items: center;
		justify-content: flex-start;
	}

	.who {
		flex: 1 1 14rem;
	}

	.fee {
		flex: 0 0 6rem;
		font-variant-numeric: tabular-nums;
	}

	.act {
		flex: 0 0 7rem;
		text-align: end;
	}

	.act:empty {
		block-size: 0;
	}

	.when {
		flex: 1 1 16rem;
	}

	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(17rem, 100%), 1fr));
		gap: var(--space-4);
		align-items: start;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.card {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius);
	}

	.card.live {
		border-color: var(--color-outline);
		background-color: var(--color-surface-container);
	}

	.card-top {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
	}

	.name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.sum {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		margin: 0;
		font-size: var(--text-subheading-size);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.facts {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
		color: var(--color-on-surface-variant);
	}

	.facts li,
	summary {
		display: flex;
		gap: var(--space-2);
		align-items: center;
	}

	.facts b {
		font-weight: 500;
		color: var(--color-on-surface);
	}

	.foot {
		padding-block-start: var(--space-3);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.cards {
		grid-template-columns: repeat(auto-fill, minmax(min(21rem, 100%), 1fr));
	}

	.cards.one {
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
	}

	.big {
		font-size: var(--text-subheading-size);
		font-weight: 600;
		line-height: 1.2;
		overflow-wrap: anywhere;
	}

	.huge {
		font-size: var(--text-heading-size);
		font-weight: 600;
		line-height: 1.1;
		font-variant-numeric: tabular-nums;
	}

	.card.wide {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4) var(--space-8);
		align-items: center;
	}

	.who-col {
		display: grid;
		flex: 2 1 18rem;
		gap: var(--space-2);
		justify-items: start;
	}

	.when-col {
		display: grid;
		flex: 1 1 12rem;
		gap: var(--space-1);
	}

	.fee-col {
		display: grid;
		flex: 0 1 10rem;
		gap: var(--space-1);
		justify-items: end;
		margin-inline-start: auto;
		text-align: end;
	}

	.card.banded {
		gap: 0;
		padding: 0;
		overflow: hidden;
		--hue: var(--color-neutral);
	}

	.card.banded.info {
		--hue: var(--color-info);
	}

	.card.banded.success {
		--hue: var(--color-status);
	}

	.card.banded.error {
		--hue: var(--color-error);
	}

	.band {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
		margin: 0;
		padding: var(--space-2) var(--space-4);
		color: color-mix(in oklab, var(--hue) 78%, var(--color-on-surface));
		background-color: color-mix(in oklab, var(--hue) 20%, var(--color-surface-bright));
	}

	.body {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
	}

	.pair {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		align-items: baseline;
		margin: 0;
	}

	.lead-row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		align-items: center;
		justify-content: space-between;
	}

	.rule {
		display: grid;
		gap: var(--space-1);
		padding-block-start: var(--space-3);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.entries,
	.before {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.entry {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
		padding-block: var(--space-4);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.entry p {
		margin: 0;
		max-inline-size: var(--measure);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		align-items: center;
	}

	.quiet {
		color: var(--color-on-surface-variant);
	}

	.before li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		justify-content: space-between;
		padding-block: var(--space-3);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	.turn.up :global(svg) {
		rotate: 180deg;
	}

	.more {
		text-align: start;
		display: grid;
		gap: var(--space-3);
		justify-items: start;
	}

	dl,
	dd {
		margin: 0;
	}

	dl {
		display: grid;
		gap: var(--space-2);
	}

	dl div {
		display: grid;
		grid-template-columns: 5rem minmax(0, 1fr);
		gap: var(--space-3);
	}

	dt {
		color: var(--color-on-surface-variant);
	}

	dd {
		max-inline-size: var(--measure);
	}

	.line {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4) var(--space-6);
		align-items: start;
	}

	.in-dialog {
		inline-size: min(36rem, 100%);
	}
</style>
