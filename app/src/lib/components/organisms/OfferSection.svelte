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
	import { actStatus } from '#lib/actStatus.svelte.js';
	import { tick, untrack } from 'svelte';
	import {
		answerBy,
		askedLabel,
		formatFee,
		getsWorkLabels,
		getsWorkRows,
		heldOffer,
		isLive,
		isOpen,
		offerStateIcons,
		offerStateVariants,
		type EngagementOffers,
		type GetsWork,
		type NewOffer,
		type Offer
	} from '#lib/offer.js';
	import { emailFormatError, type FormError } from '#lib/formErrors.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import { refusedAs } from '#lib/refusalView.js';
	import { formatCalendarDayThisYear, formatInstantThisYear } from '#lib/dates.js';
	import { dayIn } from '#lib/zonedTime.js';
	import { isDoulaSelect } from '#lib/engagementRequest.js';
	import Select from '#lib/components/atoms/Select.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import AvailableOfferActs from '#lib/components/organisms/AvailableOfferActs.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import InPlaceDate from '#lib/components/molecules/InPlaceDate.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';

	let {
		offers,
		getsWork,
		familyPick,
		timeZone,
		doulas,
		clientName = '',
		dueDate: engagementDueDate = '',
		onCreate,
		onWithdraw,
		onBook,
		onShow,
		onFamilyMet,
		onNewDay,
		createRefusal,
		isFormOpen = $bindable(false)
	}: {
		/** Whether the form for a new Offer is open (#2004). Closed by
		 * default, so the Offers are read first; the section's own opener
		 * and Cancel change it. */
		isFormOpen?: boolean;
		offers: Offer[];
		/**
		The answer the live Offers already carry (#4289), said in the form in place of the question.
		*/
		getsWork?: GetsWork;
		/**
		The family's day, while nobody is booked.
		*/
		familyPick?: EngagementOffers['familyPick'];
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
		onBook: (offerId: string) => Promise<void>;
		onShow: (offerId: string, isShown: boolean) => Promise<void>;
		onFamilyMet: (offerId: string, day: string) => Promise<void>;
		onNewDay: (day: string) => Promise<void>;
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
	let chosenWay = $state<GetsWork | undefined>();
	let familyDecidesBy = $state('');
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
	const termsFieldId = 'offer-terms';
	const getsWorkGroupName = 'offer-gets-work';
	const getsWorkFieldId = radioFieldId(getsWorkGroupName, 'first_yes');
	const familyDecidesByFieldId = 'offer-family-decides-by';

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
	let offerForbidden = $state('');

	// The one control a refusal naming the address belongs to: the address
	// field, or the Doula question when the address came off her Membership.
	const refusalFieldIds = $derived({
		email: doulaFieldId ?? (isByEmail ? emailFieldId : targetFieldId),
		staffId: doulaFieldId ?? targetFieldId,
		getsWork: getsWorkFieldId,
		familyDecidesBy: getsWork ? getsWorkFieldId : familyDecidesByFieldId,
		amountCents: feeFieldId,
		clientFirstInitial: initialFieldId,
		clientArea: areaFieldId,
		dueDate: dueDateFieldId,
		terms: termsFieldId
	});

	async function handleCreate(event: SubmitEvent) {
		event.preventDefault();
		offerForbidden = '';
		await offerSubmission.run(async () => {
			const errors: FormError[] = [];

			if (answer === undefined) {
				errors.push({ message: 'Select who to offer this work to', targetId: targetFieldId });
			} else if (doulaFieldId !== undefined) {
				if (!staffId) errors.push({ message: 'Select a Doula', targetId: doulaFieldId });
				else if (hasOpenOffer(staffId)) errors.push({ message: DOULA_HOLDS_OPEN_OFFER, targetId: doulaFieldId });
			} else if (email.trim() === '') {
				errors.push({ message: 'Enter an email address', targetId: emailFieldId });
			} else {
				const formatError = emailFormatError(email.trim());
				if (formatError) errors.push({ message: formatError, targetId: emailFieldId });
			}

			if (!getsWork && chosenWay === undefined) {
				errors.push({ message: 'Select who gets this work', targetId: getsWorkFieldId });
			} else if (!getsWork && chosenWay === 'family_pick' && familyDecidesBy === '') {
				errors.push({ message: 'Enter the day the family decides by', targetId: familyDecidesByFieldId });
			}

			// Checked here, not after the three facts below: the summary
			// lists its entries in the order the fields are on the page
			// (GOV.UK's error summary), and the fee comes before them.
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
			if (!getsWork) {
				offer.getsWork = chosenWay;
				if (chosenWay === 'family_pick') offer.familyDecidesBy = familyDecidesBy;
			}

			await onCreate(offer);
			// The refusals above leave a Doula chosen on this path.
			const sent = `Offer sent to ${isByEmail ? email : roster.find((d) => d.staffId === staffId)!.name}.`;
			isFormOpen = false;
			// Blank again for the next Offer, with nothing chosen: not the
			// last answer, and not a default (#1914). The due date goes back
			// to the one the Engagement holds (#2230).
			target = undefined;
			chosenWay = undefined;
			familyDecidesBy = '';
			staffId = '';
			email = '';
			feeDollars = '';
			terms = '';
			clientArea = '';
			dueDate = engagementDueDate;
			// Once the dialog has closed and handed focus back to its opener,
			// so the status is where focus ends.
			await tick();
			offerSent.say(sent);
		}, refusedAs(refusalFieldIds, (message) => (offerForbidden = message)));
	}

	/*
	 * #3035: the form is one act, so it opens in a Drawer (the dialog rule
	 * in DESIGN.md), which hands focus back to the opener on Cancel and
	 * Escape. A send says who was offered the work, in a status that takes
	 * focus, because the button pressed went with the form.
	 */
	const offerSent = actStatus();

	function openForm() {
		offerSent.clear();
		isFormOpen = true;
	}

	function cancelForm() {
		offerSubmission.errors = [];
		offerForbidden = '';
		isFormOpen = false;
	}

	// #2755: how many Offers are open and when the latest went out.
	const offerStateLine = $derived.by(() => {
		if (familyPick) return `${familyPick.dayPassed ? 'Nobody booked by' : 'Family decides by'} ${calendarDay(familyPick.familyDecidesBy)}`;
		if (offers.length === 0) return 'Nobody has been offered this work yet.';
		if (booked?.getsWork === 'family_pick') return '';
		const open = offers.filter((offer) => isOpen(offer));
		const [latest] = open.toSorted((a, b) => b.offeredAt.localeCompare(a.offeredAt));
		if (!latest) return 'No Offer is open.';
		return `${open.length} ${open.length === 1 ? 'Offer' : 'Offers'} open, sent ${formatInstantThisYear(latest.offeredAt, timeZone)}.`;
	});

	const calendarDay = (day: string) => formatCalendarDayThisYear(day, timeZone);

	const dayOf = (instant: string) => calendarDay(dayIn(new Date(instant), timeZone));

	// The day the answer is about: until when an open Offer waits, when a
	// decided one was decided, and when an expired one ran out.
	function answerDay(offer: Offer): string {
		if (isLive(offer)) return `until ${calendarDay(answerBy(offer, timeZone))}`;
		return offer.decidedAt ? dayOf(offer.decidedAt) : calendarDay(answerBy(offer, timeZone));
	}

	// The BFF refuses a second open Offer to one Doula in these same words.
	const DOULA_HOLDS_OPEN_OFFER = 'Select another Doula. This Doula already has an open Offer for this work.';

	function hasOpenOffer(id: string): boolean {
		const held = heldOffer(offers, id);
		return held !== undefined && isLive(held);
	}

	const doulaOptions = $derived(
		roster.map((doula) => {
			const held = heldOffer(offers, doula.staffId);
			if (!held) return { value: doula.staffId, label: doula.name };
			const word = { offered: 'Offer open', available: 'available' }[held.state as string] ?? 'declined';
			return { value: doula.staffId, label: `${doula.name} (${word} ${answerDay(held)})` };
		})
	);

	const offerName = (offer: Offer) => offer.targetName || offer.targetAddress || '';

	const booked = $derived(offers.find((offer) => offer.state === 'accepted'));

	// The family's pick who dropped out stays beside the Doulas still to book (#4289).
	const isLostPick = (offer: Offer) =>
		offer.isFamilyPick &&
		(offer.state === 'declined' || offer.state === 'withdrawn') &&
		familyPick?.familyDecidesBy === offer.familyDecidesBy;
	const isNotChosen = (offer: Offer) =>
		offer.state === 'superseded' && offer.availableOn !== undefined && booked?.familyDecidesBy === offer.familyDecidesBy;

	// The live Offers and an accepted one stay cards; the closed ones are rows under "Earlier Offers".
	const isCard = (offer: Offer) => isLive(offer) || offer.state === 'accepted' || isLostPick(offer) || isNotChosen(offer);
	function rank(offer: Offer): number {
		if (offer.state === 'accepted') return 0;
		if (offer.isFamilyPick) return 1;
		return offer.state === 'available' ? 2 : 3;
	}
	const current = $derived(offers.filter((offer) => isCard(offer)).toSorted((a, b) => rank(a) - rank(b)));
	const hasLivePick = $derived(current.some((offer) => offer.isFamilyPick && offer.state === 'available'));
	const earlier = $derived(offers.filter((offer) => !isCard(offer)));

	// Withdrawing is not undone, so it asks first in place (#2755); one Offer at a time.
	let withdrawingId = $state('');
	let canceledWithdrawId = $state('');

	function startWithdraw(offerId: string) {
		withdrawError = '';
		offerSent.clear();
		canceledWithdrawId = '';
		withdrawingId = offerId;
	}

	function cancelWithdraw() {
		canceledWithdrawId = withdrawingId;
		withdrawingId = '';
		withdrawError = '';
	}

	async function book(offer: Offer) {
		offerSent.clear();
		await onBook(offer.offerId);
		offerSent.say(`${offerName(offer)} booked`);
	}

	let isSettingDay = $state(false);
	let wasSettingDay = $state(false);

	function closeNewDay() {
		isSettingDay = false;
		wasSettingDay = true;
	}

	async function saveNewDay(day: string) {
		await onNewDay(day);
		isSettingDay = false;
		offerSent.say(`Family decides by ${calendarDay(day)}`);
	}

	async function handleWithdraw(offer: Offer) {
		withdrawError = '';
		try {
			await onWithdraw(offer.offerId);
			withdrawingId = '';
			offerSent.say(`Offer to ${offerName(offer)} withdrawn.`);
		} catch (error_) {
			withdrawError = error_ instanceof Error ? error_.message : 'We could not withdraw the Offer.';
		}
	}
</script>

<!--
	#3035: the Offers are entries read one at a time, not rows compared down a
	column, so each is a card headed by its answer (DESIGN.md, "A table
	compares"). The state line and the opener share the first row.
-->
<stack-l space="var(--space-4)">
	<div class="top">
		{#if offerStateLine}<Text text={offerStateLine} />{/if}
		{#if !createRefusal}
			{#if familyPick?.canSetNewDay && !isSettingDay}
				<Button
					label="Set a new day"
					focusOnAppearing={wasSettingDay}
					onClick={() => {
						offerSent.clear();
						isSettingDay = true;
					}}
				/>
			{/if}
			<Button label="Offer this work" variant={offers.length > 0 ? 'secondary' : 'primary'} onClick={openForm} />
		{/if}
	</div>

	{#if isSettingDay}
		<InPlaceDate label="Family decides by" blankError="Enter the day the family decides by" onSave={saveNewDay} onCancel={closeNewDay} />
	{/if}

	{#if offers.length > 0}
		{#if current.length > 0}
		<StatusCardList>
			{#each current as offer (offer.offerId)}
				{#snippet withdrawFoot()}
					{#if withdrawingId === offer.offerId}
						<InPlaceConfirm
							heading="Withdraw this Offer?"
							consequence={isOpen(offer) ? `${offerName(offer)} can no longer accept this work. You can offer it again.` : undefined}
							confirmLabel="Withdraw the Offer"
							onConfirm={() => handleWithdraw(offer)}
							onCancel={cancelWithdraw}
							error={withdrawError}
						/>
					{:else if offer.state === 'available'}
						<AvailableOfferActs
							{offer}
							name={offerName(offer)}
							isPrimary={offer.isFamilyPick || (!hasLivePick && offer.familyMetOn !== undefined)}
							onBook={() => book(offer)}
							onShow={(isShown) => onShow(offer.offerId, isShown)}
							onFamilyMet={(day) => onFamilyMet(offer.offerId, day)}
							onWithdraw={() => startWithdraw(offer.offerId)}
							isWithdrawFocused={canceledWithdrawId === offer.offerId}
						/>
					{:else}
						<Button
							label="Withdraw"
							variant="secondary"
							size="sm"
							describedBy="offer-{offer.offerId}-withdraw-name"
							focusOnAppearing={canceledWithdrawId === offer.offerId}
							onClick={() => startWithdraw(offer.offerId)}
						/>
						<span class="visually-hidden" id="offer-{offer.offerId}-withdraw-name">{offerName(offer)}</span>
					{/if}
				{/snippet}
				<StatusCard
					hue={offerStateVariants[offer.state]}
					icon={offerStateIcons[offer.state]}
					status={isLostPick(offer) ? 'Not available' : askedLabel(offer)}
					day={answerDay(offer)}
					title={offerName(offer)}
					figure={offer.amountCents === undefined ? undefined : formatFee(offer.amountCents)}
					figureNote="offered {dayOf(offer.offeredAt)}"
					foot={isLive(offer) ? withdrawFoot : undefined}
				>
					{#if offer.isFamilyPick}
						<p class="fact"><Icon name="hand-heart" size={20} /> Family's pick</p>
					{/if}
					{#if isOpen(offer)}
						<p class="fact"><Icon name="handshake" size={20} /> {getsWorkLabels[offer.getsWork]}</p>
					{:else if offer.familyMetOn || offer.state === 'available'}
						<p class="fact"><Icon name="users" size={20} /> {offer.familyMetOn ? `Family met ${calendarDay(offer.familyMetOn)}` : 'Not met yet'}</p>
					{/if}
					{#if offer.isShown && offer.state === 'available'}
						<p class="fact"><Icon name="eye" size={20} /> Shown to the family</p>
					{/if}
					{#if offer.declineReason}
						<SummaryList rows={[{ label: 'Reason', value: offer.declineReason }]} isCompact />
					{/if}
					{#if offer.terms}
						<details>
							<summary><Icon name="file-text" size={20} /> Read the terms</summary>
							<p>{offer.terms}</p>
						</details>
					{/if}
				</StatusCard>
			{/each}
		</StatusCardList>
		{/if}
		{#if earlier.length > 0}
			<stack-l space="var(--space-3)">
				<Heading level={3} text="Earlier Offers" />
				<ul class="earlier">
					{#each earlier as offer (offer.offerId)}
						<li class="earlier-row">
							<p class="earlier-line">
								<span class="earlier-status"><Icon name={offerStateIcons[offer.state]} size={20} /><strong>{askedLabel(offer)}</strong> {answerDay(offer)}</span>
								<span class="earlier-who">
									<span class="earlier-name">{offerName(offer)}</span>
									{#if offer.amountCents !== undefined}<span class="earlier-fee">{formatFee(offer.amountCents)}</span>{/if}
								</span>
							</p>
							{#if offer.declineReason}
								<SummaryList rows={[{ label: 'Reason', value: offer.declineReason }]} isCompact />
							{/if}
							{#if offer.terms}
								<details>
									<summary><Icon name="file-text" size={20} /> Read the terms</summary>
									<p>{offer.terms}</p>
								</details>
							{/if}
						</li>
					{/each}
				</ul>
			</stack-l>
		{/if}
	{/if}
</stack-l>

{#if offerSent.message}
	<Notice variant="status" message={offerSent.message} isFocusedOnAppear />
{/if}

{#if createRefusal}
	<Notice variant="info" message={createRefusal} />
{/if}

<Drawer bind:open={() => isFormOpen && !createRefusal, cancelForm} heading="Offer this work" initialFocus="first-field">
	{#if isFormOpen && !createRefusal}
		{@render offerForm()}
	{/if}
</Drawer>

{#snippet familyDayField()}
	<LabeledField id={familyDecidesByFieldId} label="Family decides by" error={offerSubmission.errorFor(familyDecidesByFieldId)}>
		{#snippet children({ id, describedBy, invalid })}
			<TextInput {id} {describedBy} {invalid} type="date" value={familyDecidesBy} onInput={(value) => (familyDecidesBy = value)} required />
		{/snippet}
	</LabeledField>
{/snippet}

{#snippet offerForm()}
	<StackedForm onSubmit={handleCreate}>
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
				hint="If the Doula is a contractor, you will be asked for the fee."
				isInline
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
						options={doulaOptions}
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
				options={doulaOptions}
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

		{#if getsWork}
			<div id={getsWorkFieldId} tabindex="-1">
				<SummaryList rows={getsWorkRows({ getsWork, familyDecidesBy: familyPick?.familyDecidesBy })} isBordered />
			</div>
		{:else}
			<RadioGroup
				legend="Who gets this work?"
				name={getsWorkGroupName}
				options={[
					{ value: 'first_yes', label: getsWorkLabels.first_yes },
					{ value: 'family_pick', label: getsWorkLabels.family_pick, conditional: familyDayField }
				]}
				value={chosenWay}
				onChange={(value) => (chosenWay = value)}
				error={offerSubmission.errorFor(getsWorkFieldId)}
			/>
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

		<FieldRow>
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
		</FieldRow>
		<LabeledField id={termsFieldId} label="Terms" error={offerSubmission.errorFor(termsFieldId)}>
			{#snippet children({ id, describedBy, invalid })}
				<Textarea {id} {describedBy} {invalid} value={terms} onInput={(next) => (terms = next)} />
			{/snippet}
		</LabeledField>

		{#if offerForbidden}
			<Notice variant="error" message={offerForbidden} isFocusedOnAppear />
		{/if}

		<FormActions>
			<Button label="Send Offer" type="submit" loading={offerSubmission.isSubmitting} />
			<Button label="Cancel" variant="secondary" onClick={cancelForm} />
		</FormActions>
	</StackedForm>
{/snippet}

<style>
	@layer components {
		.top {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-3) var(--space-6);
			align-items: center;
		}

		.fact {
			display: flex;
			gap: var(--space-2);
			align-items: center;
			margin: 0;
		}

		.earlier {
			display: grid;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.earlier-row {
			display: grid;
			gap: var(--space-2);
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.earlier-line {
			display: grid;
			gap: var(--space-1);
			margin: 0;
			color: var(--color-on-surface-variant);
		}

		.earlier-who {
			display: grid;
			gap: var(--space-1);
		}

		.earlier-status {
			display: inline-flex;
			flex-wrap: wrap;
			gap: var(--space-2);
			align-items: center;
		}

		.earlier-name {
			color: var(--color-on-surface);
			font-weight: var(--font-weight-semibold);
			overflow-wrap: anywhere;
			min-inline-size: 0;
		}

		.earlier-fee {
			font-variant-numeric: tabular-nums;
		}

		summary {
			display: flex;
			gap: var(--space-2);
			align-items: center;
			color: var(--color-on-surface-variant);
			cursor: pointer;
		}

		details p {
			margin-block: var(--space-2) 0;
			max-inline-size: var(--measure);
		}
	}
</style>
