<script lang="ts">
	import { onDestroy, onMount, tick, untrack, type Snippet } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { loadClientDetail, type ClientDetail } from '#lib/clientDetail.js';
	import { canAddDetails, detailsLinkLabel } from '#lib/clientDetailsJourney.js';
	import { detailsHref } from '../../clients/[clientId]/details/details.js';
	import { PaginatedList } from '#lib/paginatedList.svelte.js';
	import { SectionState } from '#lib/sectionState.svelte.js';
	import { FormSubmission, orThrownErrors, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import { triggerBlobDownload } from '#lib/blobDownload.js';
	import {
		attachDoula,
		attachDoulaWords,
		attachSelf,
		takeOffDoula,
		takeOffWords,
		takenOffMessage,
		changeEngagementDueDate,
		changeEngagementKind,
		changeEngagementStatus,
		downloadAttachment,
		endingReasons,
		OUTCOME_BEFORE_COMPLETION,
		loadAttachmentPreviews,
		loadEngagement,
		loadEngagementOffersOrNone as loadOffers,
		loadMessagesPage,
		loadVisitsPage,
		recordBirthOutcome,
		sendMessage,
		sendPortalInvite,
		engagementStatusText,
		engagementURL,
		yourFeeRows,
		YOUR_FEE_LINE,
		birthOutcomeWords,
		type BirthOutcomeFacts,
		type BirthOutcomeRequest,
		type EngagementSummary,
		type Visit,
		type WhoIsOn
	} from '#lib/engagementDetail.js';
	import { isDoulaSelect, kindLabel, NO_DOULA_YET_LABEL } from '#lib/engagementRequest.js';
	import {
		attachableDoulaOptions,
		loadVisitAssigneesOrNone,
		type VisitAssignee
	} from '#lib/staff.js';
	import {
		canReachPortal,
		clientSignInText,
		hasAcceptedPortalInvite,
		hasNeverBeenInvited,
		isRefusedInvite,
		refusedInviteWayOn,
		type PortalInviteSubject
	} from '#lib/portalInvite.js';
	import { isErased } from '#lib/clientStanding.js';
	import type { PageData } from './$types';
	import { stampText } from '#lib/stamp.js';
	import { landOnSection } from '#lib/landOnRow.js';
	import { firstShownMessage, unansweredSince } from '#lib/threadSummary.js';
	import ActivityEntries from '#lib/components/molecules/ActivityEntries.svelte';
	import FilterRow from '#lib/components/molecules/FilterRow.svelte';
	import { isSearchShown } from '#lib/listSearch.js';
	import { formatActivityDay, formatActivityTimestamp, formatCalendarDay, formatCalendarDayNear, formatCalendarDayThisYear, formatCalendarWeekdayDay, formatInstant, formatPostpartum, weeksAlong, scheduledVisitParts } from '#lib/dates.js';
	import { dayIn } from '#lib/zonedTime.js';
	import { callHref, formatAddress, formatPhoneNumber } from '#lib/contactDetails.js';	import { sectionOrder, type SectionHeading } from './sectionOrder.js';
	import { sectionId, sectionOfHash } from './sectionAddress.js';
	import {
		SECTION_ICONS,
		activityLine,
		birthOutcomeLine,
		contractLine,
		detailsLine,
		doulaFeesLine,
		invoicesLine,
		messagesLine,
		offersLine,
		onCallLine,
		planLine,
		superbillsLine,
		claimsLine,
		payerLine,
		visitsLine,
		type LineState,
		type ReadStatus
	} from './sectionLines.js';
	import type { ActivityEntry, ActivityGroup } from '#lib/activityLedger.js';
	import { ACTIVITY_GROUPS, entryView, loadActivityPage } from '#lib/activityEntry.js';
	import { subscribeToThreadPushMessages } from '#lib/pushRefresh.js';
	import PlanInstanceForm from '#lib/components/organisms/PlanInstanceForm.svelte';
	import {
		loadInstance,
		createInstance,
		saveAnswer,
		saveAnswers,
		setAnswer,
		toggleMultiSelectOption,
		planProgress,
		type Answers,
		type Field,
		type Instance
	} from '#lib/planInstance.js';
	import type { FieldValue } from '#lib/intakeDraft.svelte.js';
	import CarePlanPane from './CarePlanPane.svelte';
	import OnCallPane from './OnCallPane.svelte';
	import OnCallGap from './OnCallGap.svelte';
	import { gapCover } from './onCallGap.js';
	import { cardRowWords } from './cardRows.js';
	import VisitsPane from './VisitsPane.svelte';
	import ContractForm from '#lib/components/molecules/ContractForm.svelte';
	import EarlierContracts from '#lib/components/molecules/EarlierContracts.svelte';
	import ContractStatus from '#lib/components/molecules/ContractStatus.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import ContractView from '#lib/components/molecules/ContractView.svelte';
	import {
		loadContract,
		createContract,
		saveContractValues,
		sendContract,
		remindContract,
		voidContract,
		requestContractVoid,
		declineContractVoidRequest,
		downloadSignedContractPdf,
		setMergeFieldValue,
		mergeFieldLabel,
		missingMergeFieldKeys,
		editableMergeFields,
		editableValues,
		type Contract
	} from '#lib/contract.js';
	import { hasDoulaChoice, isAmbientContractor, isDoula, isOwner, isOwnerOrAdmin } from '#lib/roles.js';
	import BirthOutcomeSection from '#lib/components/organisms/BirthOutcomeSection.svelte';
	import InvoiceSection from '#lib/components/organisms/InvoiceSection.svelte';
	import SuperbillSection from './SuperbillSection.svelte';
	import ClaimsSection from './ClaimsSection.svelte';
	import type { ClaimSummary } from './claims/claim.js';
	import PayerSection from './PayerSection.svelte';
	import { isCheckedKind, isInForce, payerLabel, type PayerPeriod } from '#lib/engagementPayer.js';
	import type { SuperbillList } from './superbills/superbill.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { beginRefresh, dropHeld, heldRead, holdKey, isRefusedRead, sharedRead, whenAtRest, writesSoFar } from '#lib/heldReads.svelte.js';
	import {
		loadInvoices,
		loadContractorInvoices,
		createInvoice,
		loadBillingMode,
		loadMedicaidBlock,
		type MedicaidBlock,
		recordPayment,
		reversePayment,
		refundPayment,
		voidInvoice,
		writeOffInvoice,
		loadPaymentTerms,
		type BillingMode,
		billingAfterRaising,
		type ContractBilling,
		type ContractorInvoice,
		type ContractorOpenSummary,
		formatAmount,
		type OwedSummary,
		type Invoice,
		type InvoiceDueChoice,
		type PaymentMethod,
		type RecordPaymentInput,
		type RefundPaymentInput
	} from '#lib/invoice.js';
	import { loadRates, type Rate } from '#lib/rates.js';
	import OfferSection from '#lib/components/organisms/OfferSection.svelte';
	import DoulaFeeSection from '#lib/components/organisms/DoulaFeeSection.svelte';
	import { doulasWithoutFee as doulasWithoutFeeOf, loadDoulaFees, recordDoulaFeePaid, removeDoulaFeePaid, type DoulaFee } from '#lib/doulaFee.js';
	import { createOffer, isOpen as isOfferOpen, loadEngagementOffers, withdrawOffer, type NewOffer, type Offer } from '#lib/offer.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import MessageThread, { type Message } from '#lib/components/organisms/MessageThread.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import SummaryList, { type SummaryListRow } from '#lib/components/molecules/SummaryList.svelte';
	import PlanInstanceView from '#lib/components/molecules/PlanInstanceView.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import Dialog from '#lib/components/molecules/Dialog.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import DateFields from '#lib/components/molecules/DateFields.svelte';
	import {
		EMPTY_DATE_PARTS,
		dateFieldId,
		dateGroupRefusal,
		dateRefusalError,
		joinCalendarDay,
		splitDate,
		type DateParts
	} from '#lib/intakeDate.js';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import { RefusalError } from '#lib/formErrors.js';
	import { refusingFetcher } from '#lib/refusalView.js';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import {
		loadEngagementOnCall,
		nobodyWhen,
		type EngagementOnCall
	} from '#lib/onCall.js';

	// The Engagement comes from +page.ts's read, once it lands (#695,
	// #2249); +page.svelte draws the loading state and a refusal. The
	// other six sections still load after mount, each rendering as it
	// lands.
	//
	// `outcome` is what the save that led here did, if one did (#1710): an
	// approved start from the Start work form, or her details journey's
	// save. +page.svelte takes it, because it is handed over only while
	// the navigation runs, and that ends before this screen mounts.
	let {
		data,
		outcome
	}: { data: Omit<PageData, 'read'> & EngagementSummary; outcome?: string } = $props();
	const detail = $derived(data);

	// The Contract's PDF download opens to an Owner, an Admin, and an
	// employed Doula (ADR-0008's money row as amended by #282) and refuses
	// only a contractor -- this drawing decision is not the gate:
	// contract.ts's downloadSignedContractPdf hits the real endpoint,
	// which refuses a contractor on its own.
	const isPracticeOwnerOrAdmin = $derived(isOwnerOrAdmin(data.session));
	const superbillRead = new PageRead<SuperbillList>({ hold: 'superbills', holdSearch: [] });
	const claimsRead = new PageRead<ClaimSummary[]>({ hold: 'claims', holdSearch: [] });
	const payerRead = new PageRead<PayerPeriod[]>({ hold: 'payer', holdSearch: [] });
	// A Visit's day and time are the Practice's own (ADR-0036), here as on the Schedule.
	const timeZone = $derived(data.session.timezone);
	const canReadContractMoney = $derived(!isAmbientContractor(data.session));

	// InvoiceSection's Owner branch (#270): only an Owner gets the link to
	// the Payments settings screen, matching PostConnectHandler's own
	// Owner-only gate.
	const isPracticeOwner = $derived(isOwner(data.session));
	const paymentsSettingsHref = $derived(
		resolve('/practices/[practiceId]/settings/payments', { practiceId: page.params.practiceId! })
	);
	// #2240: an Invoices list row links here with `#invoice-<id>`.
	const landOnInvoiceId = $derived(/^#invoice-(.+)$/.exec(page.url.hash)?.[1]);
	const isLandingOnContract = $derived(/^#(contract|void-request)-/.test(page.url.hash));

	// #280: the Birth Plan's own address -- a reading and taking-away
	// surface, distinct from this page's own editing form below.
	const birthPlanHref = $derived(
		resolve('/practices/[practiceId]/engagements/[engagementId]/birth-plan', {
			practiceId: page.params.practiceId!,
			engagementId: page.params.engagementId!
		})
	);

	// The reference every read on this page is about. Derived rather than
	// captured, so a client-side navigation to a sibling Engagement is
	// picked up by the reads below.
	const reference = $derived({
		practiceId: page.params.practiceId!,
		engagementId: page.params.engagementId!
	});

	// #253: the Engagement's status and its next legal moves, overlaid on
	// the load-time read once a move succeeds -- so the page reflects it
	// without a reload. Written by both paths below (the bare-click moves
	// and the completing form), which is why it is one plain $state
	// rather than living inside either path's own submission object.
	// undefined means "no move made yet", in which case
	// `displayStatus`/`displayStatusMoves` fall back to `detail` itself.
	let statusOverride = $state<{ status: string; statusMoves: string[] } | undefined>();
	const displayStatus = $derived(statusOverride?.status ?? detail?.status ?? '');
	const displayStatusMoves = $derived(statusOverride?.statusMoves ?? detail?.statusMoves ?? []);
	const isIntake = $derived(displayStatus === 'intake');
	const headerStatusMoves = $derived(isIntake ? displayStatusMoves.filter((move) => move !== 'completed') : displayStatusMoves);
	const isEndableFromIntake = $derived(isIntake && displayStatusMoves.includes('completed'));

	// intake -> active and the reopen correction are bare commands, not a
	// form -- nothing is asked of the caller, so this stays SectionState +
	// Notice, the same shape every other row control on this page uses
	// (reassign, schedule, notes).
	const directMove = new SectionState<void>(undefined);

	// #3039: the three acts sit on the header strip, each beside the fact it
	// changes, and each opens one dialog (`openChange` names it). A save closes
	// it and says what changed in a status that takes focus; a refusal leaves
	// it open, beside the refusal.
	type SummaryChange = 'due' | 'carePhase' | 'doula';
	let openChange = $state<SummaryChange | undefined>();
	let statusChangedMessage = $state('');

	const closeChangeDialog = (change: SummaryChange) => (isOpen: boolean) => {
		if (!isOpen && openChange === change) cancelChange(change);
	};

	function cancelChange(change: SummaryChange) {
		openChange = undefined;
		if (change === 'doula') closeTakeOff();
	}

	let isReopenFocused = $state(false);

	async function focusReopen() {
		isReopenFocused = false;
		await tick();
		isReopenFocused = true;
	}

	function openAct(change: SummaryChange) {
		openChange = change;
		statusChangedMessage = '';
		selfAttachedMessage = '';
		dueChangedMessage = '';
		attachSubmission.errors = [];
		if (change === 'due') openDueForm();
	}

	function closeChange(message: string) {
		openChange = undefined;
		statusChangedMessage = message;
	}

	async function handleStatusMoveClick(move: string) {
		if (move === 'completed') {
			openAct('carePhase');
			return;
		}
		statusChangedMessage = '';
		selfAttachedMessage = '';
		dueChangedMessage = '';
		const hasMoved = await directMove.mutate(async () => {
			statusOverride = await changeEngagementStatus(apiFetchWithSession, reference, move);
		}, 'We could not change the status.');
		if (!hasMoved) return;
		closeChange(`Care is now ${engagementStatusText(displayStatus)}.`);
		await refreshWhoIsOn();
		await loadOnCall();
		await loadDoulaFeesSection();
		await loadActivity();
	}

	// Completing asks for a reason -- GOV.UK's question-page pattern
	// (ADR-0021), the same FormSubmission/ErrorSummary shape
	// engagement-requests/new's own Refuse-shaped radio group uses, not a
	// hand-rolled error string: `errorFor` is what lets RadioGroup show
	// the same wording ErrorSummary lists at the top.
	const completeSubmission = new FormSubmission();
	let completeReasonValue = $state('');
	let completeNoteValue = $state('');
	const endingReasonFieldId = `ending-reason-${endingReasons[0]!.value}`;
	// Keyed by the BFF's own json tags (engagement.TransitionRequest), so
	// a refusal it names lands on the control it is about (#488). `status`
	// has no control -- the two paths are named buttons -- so a refusal
	// naming it stays an untargeted summary entry.
	const completeFieldIds = { endingReason: endingReasonFieldId };

	async function handleCompleteSubmit(event: SubmitEvent) {
		event.preventDefault();
		await completeSubmission.run(async () => {
			if (!completeReasonValue) {
				return [{ message: 'Select why care is ending', targetId: endingReasonFieldId }];
			}
			statusOverride = await changeEngagementStatus(
				apiFetchWithSession,
				reference,
				'completed',
				completeReasonValue,
				completeNoteValue || undefined
			);
			completeReasonValue = '';
			completeNoteValue = '';
			closeChange(`Care is now ${engagementStatusText(displayStatus)}.`);
			// #2270: completion ends every Attachment, so On call is read
			// again too, and no longer lists a Doula who is off the birth.
			// So are the Doula fees (#2605), whose rows read each ended
			// Attachment's span.
			await refreshWhoIsOn();
			await loadOnCall();
			await loadDoulaFeesSection();
			await loadActivity();
		}, orThrownErrors(completeFieldIds));
	}

	// The app-side mirror of api/internal/engagement/transition.go's own
	// refuseFactWrite: a contractor Doula may not write any of ADR-0015's
	// mutable Engagement facts, and neither may a member holding none of
	// the three roles. Shared by the birth-outcome and kind sections
	// below, which both gate on this exact role table. Drawing only,
	// never the gate -- the endpoint refuses her whether or not the
	// control was drawn (ADR-0006).
	const canWriteFact = $derived(
		!isAmbientContractor(data.session) && (isPracticeOwnerOrAdmin || isDoula(data.session))
	);

	// #943: what happened to the pregnancy, overlaid on the load-time read
	// once a record succeeds, exactly as statusOverride above does -- so
	// the section reads back the new pair without a reload. `undefined`
	// means "no write on this page view", which falls back to `detail`.
	// The overlay holds the whole pair rather than the outcome alone,
	// because a *cleared* pair is a write whose result is two absences,
	// and two separate overrides could not tell that apart from "nothing
	// written yet" (recordBirthOutcome normalizes the endpoint's own
	// `null`s to absent before this ever sees them).
	let birthOutcomeOverride = $state<BirthOutcomeFacts | undefined>();
	const birthOutcome = $derived<BirthOutcomeFacts>(
		birthOutcomeOverride ?? {
			birthOutcome: detail?.birthOutcome,
			pregnancyEndedOn: detail?.pregnancyEndedOn,
			birthOutcomeRecordedBy: detail?.birthOutcomeRecordedBy,
			birthOutcomeRecordedAt: detail?.birthOutcomeRecordedAt
		}
	);

	async function handleRecordBirthOutcome(
		request: BirthOutcomeRequest,
		fieldIds: Record<string, string>
	) {
		const result = await recordBirthOutcome(apiFetchWithSession, reference, request, fieldIds);
		if (result.kind === 'recorded') {
			birthOutcomeOverride = result.facts;
			void refreshBirthPlanOffer();
			void loadActivity();
		}
		return result;
	}

	// #2277, #2317: whether a Birth Plan can be started, and whether the
	// Client is shown one, as the BFF answers it. A kind change or a
	// recorded outcome on this page view reads the answer again rather
	// than re-spelling ADR-0015's rule here.
	let birthPlanOfferOverride = $state<Pick<EngagementSummary, 'offersBirthPlanToStart' | 'offersBirthPlan'>>();
	const birthPlanOffer = $derived(
		birthPlanOfferOverride ?? {
			offersBirthPlanToStart: detail.offersBirthPlanToStart,
			offersBirthPlan: detail.offersBirthPlan
		}
	);

	const NO_BIRTH_PLAN_ON_POSTPARTUM = 'No Birth Plan. This is postpartum care.';
	const NO_BIRTH_PLAN_AFTER_OUTCOME = 'No Birth Plan. The birth outcome is recorded.';

	async function refreshBirthPlanOffer() {
		try {
			const response = await apiFetchWithSession(engagementURL(reference));
			if (!response.ok) return;
			const fresh: EngagementSummary = await response.json();
			birthPlanOfferOverride = {
				offersBirthPlanToStart: fresh.offersBirthPlanToStart,
				offersBirthPlan: fresh.offersBirthPlan
			};
		} catch {
			// The write refuses a stale Start on its own.
		}
	}

	// #874: what the Practice sold, overlaid on the load-time read once a
	// change succeeds -- the same statusOverride shape above. ADR-0015:
	// mutable in both directions while the pregnancy is still expected, so
	// this is a bare command (no form asks anything), the same shape the
	// status section's own reopen/activate moves use.
	const kindChange = new SectionState<void>(undefined);
	let kindOverride = $state<string | undefined>();
	let kindChangedMessage = $state('');
	const displayKind = $derived(kindOverride ?? detail?.kind ?? '');
	// ADR-0015's other kind rule, beside the role gate every mutable fact
	// shares: "the product stops offering a postpartum -> birth change
	// once the birth outcome is recorded, because attending a birth that
	// has already happened means nothing." Reads the same overlaid
	// `birthOutcome` the section above renders, so an outcome recorded
	// earlier on this same page view hides the button without a reload --
	// the endpoint refuses the write either way (refuseUpgradeAfterBirth);
	// this only decides whether the control is drawn. The downgrade,
	// 'birth' -> 'postpartum', carries no such caveat.
	const CARE_KINDS = ['birth', 'postpartum'];
	const isBirthRefused = $derived(displayKind !== 'birth' && birthOutcome.birthOutcome !== undefined);

	async function handleChangeKind(target: string) {
		if (target === displayKind) return;
		kindChangedMessage = '';
		const isChanged = await kindChange.mutate(async () => {
			const result = await changeEngagementKind(apiFetchWithSession, reference, target);
			kindOverride = result.kind;
			void refreshBirthPlanOffer();
			kindChangedMessage = `Now set to ${kindLabel(result.kind)}.`;
		}, 'We could not change what the Practice sold.');
		if (isChanged) await loadActivity();
	}

	// #2013: the due date, overlaid on the load-time read once a change
	// succeeds -- the kindOverride shape above. A dating scan or a
	// midwife's revised estimate moves it in real care. It is a question,
	// not a command, so it is a form: GOV.UK's date input (DateFields),
	// with the boxes starting on the date held now. The role gate is
	// canWriteFact, the one every mutable fact shares; the endpoint
	// refuses a contractor Doula whatever is drawn. Unlike kind, a
	// recorded birth outcome does not take the Change away: ADR-0015
	// freezes the outcome and its date, not the due date.
	let dueDateOverride = $state<string | undefined>();
	const displayDueDate = $derived(dueDateOverride ?? detail?.dueDate);
	let dueChangedMessage = $state('');
	let dueParts = $state<DateParts>({ ...EMPTY_DATE_PARTS });
	const dueSubmission = new FormSubmission();
	const DUE_DATE_NAME = 'due-date';
	// Keyed by engagement.DueDateChangeRequest's json tag (#488), aimed at
	// the first box: a <fieldset> is not focusable.
	const dueFieldIds = { dueDate: dateFieldId(DUE_DATE_NAME, 'month') };
	const dueRefusal = $derived(dateGroupRefusal(dueSubmission.errors, DUE_DATE_NAME));

	function openDueForm() {
		dueParts = displayDueDate === undefined ? { ...EMPTY_DATE_PARTS } : splitDate(displayDueDate);
		dueSubmission.errors = [];
	}

	async function handleDueSubmit(event: SubmitEvent) {
		event.preventDefault();
		let isSaved = false;
		await dueSubmission.run(async () => {
			const date = joinCalendarDay(dueParts, 'The due date');
			if (!date.ok) return [dateRefusalError(DUE_DATE_NAME, date)];
			if (date.value === '') {
				return [{ message: 'Enter the due date', targetId: dateFieldId(DUE_DATE_NAME, 'month') }];
			}
			const result = await changeEngagementDueDate(apiFetchWithSession, reference, date.value);
			dueDateOverride = result.dueDate;
			openChange = undefined;
			dueChangedMessage = `The due date is now ${formatCalendarDay(result.dueDate)}.`;
			isSaved = true;
		}, orThrownErrors(dueFieldIds));
		if (!isSaved) return;
		// The On-call window is drawn from the due date, and the ledger has
		// a new entry: both sections are read again, each with its own
		// error state, the same pair handleAttachSelf re-reads.
		await loadOnCall();
		await loadActivity();
	}

	// #1598: who is on this Engagement, overlaid on the load-time read the
	// way statusOverride is. The BFF decides both halves -- the names, and
	// whether "Put me on this work" is hers to press
	// (engagement.canAttachSelf, the function its own write asks) -- and
	// this page only draws them. `undefined` means "nothing on this page
	// view has changed who is on it".
	let whoIsOnOverride = $state<WhoIsOn | undefined>();
	const attachedDoulas = $derived(whoIsOnOverride?.doulas ?? detail.doulas);
	const canAttachSelf = $derived(whoIsOnOverride?.canAttachSelf ?? detail.canAttachSelf);

	// A bare command, the shape the kind change above has: nothing is
	// asked of her, so it is one button, SectionState and a Notice, and
	// not a form. One press is the whole act (Mark's decision on #1515,
	// Q7), so there is no confirmation step either: she puts herself on
	// work at her own Practice, and the ledger below records it.
	const selfAttach = new SectionState<void>(undefined);
	let selfAttachedMessage = $state('');
	let coverMessage = $state('');
	const savedMessage = $derived(selfAttachedMessage || dueChangedMessage || statusChangedMessage || coverMessage);

	let savedRegion = $state<HTMLElement>();
	// A closing dialog gives focus back to its opener; the saved Notice takes it a tick later.
	$effect(() => {
		if (!savedMessage || !savedRegion) return;
		const region = savedRegion;
		const timer = setTimeout(() => region.querySelector('p')?.focus(), 0);
		return () => clearTimeout(timer);
	});

	async function handleAttachSelf() {
		selfAttachedMessage = '';
		dueChangedMessage = '';
		statusChangedMessage = '';
		const isAttached = await selfAttach.mutate(async () => {
			whoIsOnOverride = await attachSelf(apiFetchWithSession, reference);
			openChange = undefined;
			selfAttachedMessage = 'You are on this work.';
		}, 'We could not put you on this work. Try again.');
		if (!isAttached) return;
		// A birth with a Doula on it can have an On-call window, and the
		// ledger has a new entry: both sections are re-read, each with its
		// own error state.
		await loadOnCall();
		await loadActivity();
	}

	// Three other writes on this page change who is on the Engagement, and
	// none of them answers with it: a Visit that names an employee grants
	// her an Attachment (create and reassign), completion ends every
	// Attachment, and a reopen leaves them ended. So the Engagement is read
	// again after each. A failed re-read is swallowed for the reason
	// refreshStatusAfterScheduling gives: the write succeeded and is
	// reported, and a stale control corrects itself -- the press of a
	// person already on it is a 200 that answers with the true list.
	async function refreshWhoIsOn() {
		try {
			const { doulas: refreshedDoulas, canAttachSelf: refreshedCanAttach } = await loadEngagement(
				apiFetchWithSession,
				reference
			);
			whoIsOnOverride = { doulas: refreshedDoulas, canAttachSelf: refreshedCanAttach };
			// "You are on this work." was true when it was said. A
			// later write can end her Attachment (completion), so the
			// message goes when who is on it is read again.
			selfAttachedMessage = '';
		} catch {
			// Left as it was; a reload reads who is on it.
		}
	}

	/** The label a status-move button carries -- "Reopen" reads as a
	 * correction (ADR-0015: "Reopen is undo, not resumption"), never as
	 * the same word a first activation uses, even though both moves land
	 * on 'active'. */
	const END_CARE_HINT_ID = 'end-care-hint';
	const FACT_PHASE_ID = 'fact-care-phase';
	const FACT_DUE_ID = 'fact-due';
	const FACT_DOULAS_ID = 'fact-doulas';
	const endCareTitle = $derived(`End care for ${detail.clientDisplayName}?`);
	const endCareHint = $derived(`Do this when your work with ${detail.clientDisplayName} is over, after the last postpartum Visit.`);

	function statusMoveLabel(move: string): string {
		if (move === 'completed') return 'End care';
		return displayStatus === 'completed' ? 'Reopen (correction)' : 'Start care';
	}

	// Visits are newest-logged-first from the BFF (#446); a further page is
	// appended to what is already loaded, and the table shows them sorted
	// by date (`sortedVisits`, #1999). Loading the first page and adding a
	// Visit are separate SectionState instances (#841) so neither action's
	// busy flag lights up the other's control; a failed load says so above
	// the table, a refused add in the add form.
	const visits = new PaginatedList<Visit>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadVisitsPage(apiFetchWithSession, reference, cursor),
		failureMessage: 'We could not load more Visits.'
	});
	const visitsLoad = new SectionState<Awaited<ReturnType<typeof loadVisitsPage>> | undefined>(undefined);
	// The BFF's own "next" (#2755), over every Visit and not the rows loaded.
	let nextVisit = $state<Visit | undefined>();
	let upcomingVisits = $state<Visit[]>([]);
	// The BFF's own "last" (#2991): the newest Visit that has happened, named
	// in the state line so the notes a Doula wrote last time are one press away.
	let lastVisit = $state<Visit | undefined>();

	// #486 AC4: the same record-scoped ledger the practice-wide feed reuses,
	// through engagement.ListActivityHandler (unchanged by #486) --
	// ADR-0008's money tier already applies there, per that handler's own
	// doc comment.
	// #2755: the kind the BFF narrows the ledger to; never a filter over the
	// rows already loaded.
	// The kind is in the address (`?activity=`, #2755), so Back and a shared link
	// keep it; the Engagement's own read never takes the query, so a change of
	// kind re-reads only the Activity.
	type ActivityKind = Exclude<ActivityGroup, 'practice'> | '';
	const ACTIVITY_CARE_KINDS = ACTIVITY_GROUPS.filter((option): option is { kind: ActivityKind; label: string } => option.kind !== 'practice');
	const kindOfAddress = (): ActivityKind =>
		ACTIVITY_CARE_KINDS.find((option) => option.kind !== '' && option.kind === page.url.searchParams.get('activity'))
			?.kind ?? '';
	let activityKind = $state<ActivityKind>(kindOfAddress());
	const careNarrowing = (kind: ActivityKind) => ({ engagement: reference.engagementId, kind });
	const activity = new PaginatedList<ActivityEntry>({
		first: { items: [], hasMore: false },
		loadPage: (cursor) => loadActivityPage(apiFetchWithSession, reference.practiceId, careNarrowing(activityKind), cursor),
		failureMessage: 'We could not load more Activity.'
	});
	const activityLoad = new SectionState<Awaited<ReturnType<typeof loadActivityPage>> | undefined>(undefined);
	const activityError = $derived(activityLoad.error);

	// #2105: the newest eight entries, as the Overview's Recent activity
	// shows (#2006), because every entry stacked as a record card made
	// this section about 3,000px of an 8,815px page at 390px. "Load more"
	// shows the rest in place: no screen holds one Engagement's whole
	// ledger, and the Practice's Activity screen cannot narrow to one. The
	// first press shows the entries already read, and the next press reads
	// the next page, as it did before.
	// The Overview keeps its eight; the record, which has nine sections to
	// get through, draws five.
	const FIRST_ACTIVITY_ROWS = 5;
	let isWholeLedgerShown = $state(false);
	const shownActivity = $derived(
		isWholeLedgerShown ? activity.items : activity.items.slice(0, FIRST_ACTIVITY_ROWS)
	);
	const hasMoreActivity = $derived(activity.hasMore || shownActivity.length < activity.items.length);

	function showMoreActivity() {
		if (isWholeLedgerShown) {
			activity.loadMore();
			return;
		}
		isWholeLedgerShown = true;
	}

	const portalInvite = new SectionState('');
	const portalInviteLink = $derived(portalInvite.value);
	const portalInviteError = $derived(portalInvite.error);
	const isSendingPortalInvite = $derived(portalInvite.isBusy);
	const clientFirstName = $derived(detail.clientName.split(' ', 1)[0]);
	const inviteToSignInLabel = $derived(`Invite ${clientFirstName} to sign in`);

	// #255: once a portal invite send succeeds, this overlays the
	// load-time read the same way statusOverride (#253, below) does --
	// so the Contract section's block lifts and the "Send portal invite"
	// action's own visibility updates without a reload. An invited row
	// whose send is queued ('pending', the outbox row's own default) is
	// exactly what portalinvite.invite() leaves behind.
	let clientPortalOverride = $state<PortalInviteSubject | undefined>();
	const clientPortalState = $derived<PortalInviteSubject>(
		clientPortalOverride ?? {
			portalInviteStatus: detail?.clientPortalInviteStatus,
			portalInviteDelivery: detail?.clientPortalInviteDelivery,
			emailSuppressed: detail?.clientEmailSuppressed
		}
	);
	const hasNeverInvitedClient = $derived(hasNeverBeenInvited(clientPortalState));
	// #2522: an accept refused because her login reaches another record
	// here. Nothing from this record reaches her, so it holds the Contract
	// back as never-invited does. Send portal invite stays: a new invite
	// asks again (InviteHandler clears the refusal).
	const isInviteRefused = $derived(isRefusedInvite(clientPortalState));
	const hasAcceptedPortalAccess = $derived(hasAcceptedPortalInvite(clientPortalState));
	// The question PostSendContractHandler asks (portalinvite's
	// CanReachPortal): an invite that expired, was withdrawn or never
	// arrived holds Send back as never-invited does.
	const canClientReachPortal = $derived(canReachPortal(clientPortalState));
	const isClientErased = $derived(isErased(detail?.clientStanding ? { standing: detail.clientStanding } : undefined));
	const hasClientEmailOnFile = $derived(detail?.clientHasEmail ?? true);
	// InvoiceSection's own standing check (#270) -- defaults true so an
	// in-flight load never flashes the "cannot pay" Notice before
	// `detail` resolves, the same reasoning hasClientEmailOnFile above
	// already uses. Named canClientsPay, word order swapped from the wire
	// field's clientsCanPay, only because unicorn/consistent-boolean-name
	// requires a local boolean binding to start with "can"/"is"/etc; the
	// prop it's passed into below is still clientsCanPay.
	const canClientsPay = $derived(detail?.clientsCanPay ?? true);

	// #2004: a Client reads a Message only through her portal account, so
	// until she has accepted an invite the thread offers no form and says
	// why, and what opens it. Drawing only: the same words the drawing's
	// empty Messages section has.
	const erasedBecause = (consequence: string) => (isClientErased ? `This Client was erased, so ${consequence}.` : undefined);
	const messageBlock = $derived.by(() => {
		if (hasAcceptedPortalAccess) return;
		if (isClientErased) return 'This Client was erased, so no message can be sent.';
		const name = detail.clientName;
		if (!hasClientEmailOnFile) {
			return `${name} has no email address on file, so cannot be invited to sign in to read a message. Add an email address first.`;
		}
		if (isInviteRefused) return `${name} signs in through another record, so cannot read a message sent from this one. ${refusedInviteWayOn}`;
		if (hasNeverInvitedClient) {
			return `${name} has not set up Client sign-in yet. The thread opens once ${name} has.`;
		}
		return `The thread opens once ${name} has set up Client sign-in.`;
	});

	// #2004, #2146: one line for each place the page says a Contract waits
	// on the portal -- the Draft's Send gate and the empty Contract section
	// -- and one for the reason an invite cannot be sent, shared by the
	// header and the empty Contract section, so each says the same thing.
	const inviteBeforeContractMessage =
		'Invite this Client to sign in before sending the Contract. The Contract can only be viewed and signed once Client sign-in is set up.';
	const noEmailForInviteMessage = $derived(
		isClientErased
			? 'This Client was erased, so nobody can be invited to sign in.'
			: 'This Client has no email address on file. Add one before inviting this Client to sign in.'
	);
	const refusedBeforeContractMessage = `This Client signs in through another record, so cannot sign a Contract sent from this one. ${refusedInviteWayOn}`;
	const newInviteBeforeContractMessage =
		'Invite this Client to sign in again before sending the Contract. The last invitation did not arrive or can no longer be accepted.';
	// #2146: what the empty Contract section says while the Client has no
	// portal account: the same states as messageBlock above. An invite
	// that can still be accepted does not hold Send back, so that state
	// names the acceptance signing waits on rather than asking for an
	// invite again; one that cannot asks for a new one.
	const contractInviteBlock = $derived.by(() => {
		if (hasAcceptedPortalAccess) return;
		if (isClientErased || !hasClientEmailOnFile) return noEmailForInviteMessage;
		if (isInviteRefused) return refusedBeforeContractMessage;
		if (hasNeverInvitedClient) return inviteBeforeContractMessage;
		if (!canClientReachPortal) return newInviteBeforeContractMessage;
		return 'The Contract can only be viewed and signed once this Client has set up Client sign-in.';
	});

	let messages = $state<Message[]>([]);
	const isInviteLeadMerged = $derived(Boolean(messageBlock) && hasNeverInvitedClient && hasClientEmailOnFile && messages.length === 0);
	let messagesCursor = $state('');
	let isMessagesHasMore = $state(false);
	// From the last Message a Staff member sent, so the Client's are read with what they answer; the rest in place on request.
	const SHOWN_MESSAGES = 1;
	let isEarlierMessagesShown = $state(false);
	// Read when the thread loads, so a send adds to the bottom and takes nothing from the top.
	let firstShownMessageId = $state<string>();
	const shownMessages = $derived.by(() => {
		const start = isEarlierMessagesShown ? 0 : messages.findIndex((message) => message.messageId === firstShownMessageId);
		return messages.slice(Math.max(0, start));
	});
	const hasEarlierMessages = $derived(shownMessages.length < messages.length || isMessagesHasMore);
	// Load (including "load older") and download are separate SectionState
	// instances so downloading an attachment never lights up the "Load
	// older" spinner. Both write the one Notice the thread renders. A
	// send is the compose form's own: MessageThread holds its refusals and
	// its busy state, against the field each names (#1952).
	const messagesLoad = new SectionState<Awaited<ReturnType<typeof loadMessagesPage<Message>>> | undefined>(undefined);
	const messagesDownload = new SectionState<void>(undefined);
	// "Show earlier" reads older Messages: its failure stays beside its
	// button and never takes the thread's rows away.
	const messagesOlder = new SectionState<void>(undefined);
	const messagesError = $derived(messagesOlder.error || messagesDownload.error);
	const isLoadingOlderMessages = $derived(messagesOlder.isBusy);
	// Object URLs for image attachments, keyed by messageId, so images
	// render inline in the thread (not just downloadable) -- fetched via
	// apiFetchWithSession since the attachment endpoint requires the
	// caller's session cookie, which a plain <img src> can't send.
	let attachmentPreviewURLs = $state<Record<string, string>>({});
	let unsubscribePushMessages: () => void = () => {};

	type PlanType = 'care_plan' | 'birth_plan';
	// The Engagement view's Care Plan and Birth Plan sections both render
	// off this one list -- see planInstance.ts's doc comment: they're driven
	// by the same generic Plan Instance API, parameterized by plan type.
	const planSections: { type: PlanType; heading: string }[] = [
		{ type: 'care_plan', heading: 'Care Plan' },
		{ type: 'birth_plan', heading: 'Birth Plan' }
	];
	// One SectionState per plan type -- Care Plan and Birth Plan are two
	// sections, not one, so a failure or a busy save in either never
	// touches the other's.
	const planState: Record<PlanType, SectionState<Instance | undefined>> = {
		care_plan: new SectionState<Instance | undefined>(undefined),
		birth_plan: new SectionState<Instance | undefined>(undefined)
	};
	// Distinct from planState[type].isBusy: this gates whether the section
	// renders a Form or a Create button at all, and stays true once the
	// first load has settled, success or failure -- same as isContractLoaded
	// below.
	let planLoaded = $state<Record<PlanType, boolean>>({ care_plan: false, birth_plan: false });
	// A plan that exists and could not be read says so, never "not started".
	let planLoadFailed = $state<Record<PlanType, boolean>>({ care_plan: false, birth_plan: false });

	// Named contractState, not contractSection: that name is already the
	// RecordDetail section snippet below (content: contractSection), and a
	// script binding can't share it.
	const contractState = new SectionState<Contract | undefined>(undefined);
	const contract = $derived(contractState.value);
	const contractError = $derived(contractState.error);
	const isContractBusy = $derived(contractState.isBusy);
	let isContractLoaded = $state(false);

	// #258: block over warn -- the same precondition PostSendContractHandler
	// enforces server-side, checked here so the Send control never offers a
	// click that the server would refuse anyway. `contract.values` carries
	// every merge field value in one map (#969 retired the money/scope
	// split), so a filled money field is never flagged as missing.
	const missingMergeFields = $derived(
		contract ? missingMergeFieldKeys(contract.mergeFields, contract.values) : []
	);

	// #1876: the merge fields ContractForm offers for editing. Save sends
	// only these (editableValues removes price), so a Draft with none of
	// them has nothing to save, and the page does not offer Save.
	const contractEditableFields = $derived(contract ? editableMergeFields(contract.mergeFields) : []);

	// #1885: block over warn -- PostContractHandler refuses a Contract when
	// the Practice has no rate for the Engagement's kind (#967), so "Create
	// Draft Contract" is live only once the rates are known and this kind
	// has one. Read only while there is no Contract (loadContractSection),
	// and from displayKind, so a kind change on this page moves the block
	// with no second read: the response always holds both kinds.
	const ratesState = new SectionState<Rate[] | undefined>(undefined);
	const hasRateForKind = $derived(
		typeof ratesState.value?.find((rate) => rate.kind === displayKind)?.amountCents === 'number'
	);
	const canCreateContract = $derived(hasRateForKind && !isClientErased);
	const isRateMissing = $derived(ratesState.value !== undefined && !hasRateForKind);
	// The settings hub lists Rates only for an Owner or Admin, so only they
	// get the link; anyone else is told who can set the rate.
	const noRateMessage = $derived(
		isPracticeOwnerOrAdmin
			? `Your Practice has no ${displayKind} rate yet, so you cannot create a Contract.`
			: `Your Practice has no ${displayKind} rate yet, so you cannot create a Contract. Ask an owner or admin to set one.`
	);

	// Named invoicesState for the same reason as contractState above.
	const invoicesState = new SectionState<Invoice[]>([]);
	const invoices = $derived(invoicesState.value);
	// #2094: a contractor's rows, dates and status with no money, read
	// from the same route in a shape of their own.
	const contractorInvoicesState = new SectionState<ContractorInvoice[]>([]);
	// #2829: what the Contract has billed, read with the list. A money
	// reader gets the figures; a contractor only whether any is left.
	let contractBilling = $state<ContractBilling | undefined>();
	let hasUnbilledForContractor = $state(true);
	let contractorOpen = $state<ContractorOpenSummary>({ openCount: 0, overdueCount: 0 });
	// What every open Invoice adds up to (#2755), the BFF's sum for a money reader.
	let owed = $state<OwedSummary | undefined>();
	const invoicesError = $derived(invoicesState.error || contractorInvoicesState.error);

	// #271: undefined until this Practice has chosen a billing rail --
	// InvoiceSection itself decides what to render for that, from the
	// same standing fact clientsCanPay/hasClientEmail already are.
	const billingModeState = new SectionState<BillingMode | undefined>(undefined);
	// #3478: whether a Medicaid Payer refuses Invoices here. A read that
	// fails leaves it unset; the BFF refuses the Invoice all the same.
	let medicaidBlock = $state<MedicaidBlock>();
	const billingMode = $derived(billingModeState.value);
	// An empty list that has not been read is not "No Invoices yet.", and a
	// billing mode that has not been read is not "Create Invoice".
	const isInvoicesSettled = $derived(
		(canReadContractMoney ? invoicesState.hasSettled : contractorInvoicesState.hasSettled) &&
			billingModeState.hasSettled
	);

	const practiceTimezone = $derived(timeZone);
	// #2828: the Practice's payment terms, the answer Create Invoice's due
	// question has chosen. 0 until read; real terms are at least a day.
	const paymentTermsState = new SectionState(0);
	const paymentTermsDays = $derived(paymentTermsState.value);

	// Offers on this Engagement (#317). Owner/Admin only at the BFF, so a
	// Doula's load simply fails and the section stays hidden -- the read
	// table keeps who-was-asked away from her, and an error banner about
	// it would only be noise on her own screen. loadEngagementOffersOrNone
	// (engagementDetail.ts) already turns that refusal into `undefined`
	// rather than a throw, so offersState.error is never rendered here on
	// purpose -- the section's rule is silence, not a Notice. Named
	// offersState for the same reason as contractState above.
	const offersState = new SectionState<unknown[] | undefined>(undefined);
	const offers = $derived((offersState.value as Offer[] | undefined) ?? []);

	// #2271: each contractor's fee and whether it was paid. Owner and Admin
	// only: loadDoulaFees answers undefined for anyone the BFF refuses, and
	// the section is then left out, as Offers is. Drawn only when some
	// Doula on the Engagement has a fee, since there is nothing else to say.
	// #2492: the Engagement read says so up front, so the section stands
	// from the first frame and its heading never joins the page late.
	const doulaFeesState = new SectionState<DoulaFee[] | undefined>(undefined);
	// The BFF answers a refused read with an absence (loadDoulaFees), which is not a list with nobody in it.
	const isDoulaFeesUnread = $derived(doulaFeesState.error !== '' || (doulaFeesState.hasSettled && doulaFeesState.value === undefined));
	const doulasWithoutFee = $derived(doulasWithoutFeeOf(attachedDoulas, doulaFeesState.value ?? []));
	const isDoulaFeesVisible = $derived(
		data.hasDoulaFees || (doulaFeesState.value?.length ?? 0) > 0 || isDoulaFeesUnread
	);

	// The Practice's Doulas, read once for the whole page (#268): the
	// Offers section offers them, and so do the two Visit pickers. One
	// read, so the two sections can never disagree about who is on the
	// roster, and one place that decides what a refusal means.
	//
	// Read through the Engagement, not through the Practice-wide roster
	// (#911). Whether a Doula may be *named on a Visit here* is an
	// Engagement-scoped fact -- a contractor needs the attachment her own
	// acceptance of an Offer opened -- and the roster read could not know
	// it, so both pickers offered names the BFF then refused with a 400.
	// The BFF answers it now, from the same code its own write enforces
	// with (api/internal/visit/nameable.go). The Offers section takes the
	// same rows: it wants the identity half, which has not changed.
	//
	// `undefined` is "this reader may not be offered a colleague at all"
	// -- the read is Owner/Admin (ADR-0008), and loadVisitAssigneesOrNone
	// answers a refusal with an absence rather than a throw. Every
	// assign-shaped control on this page is drawn off that absence, which
	// is #274: the screen must not offer a Visit write the reader's own
	// role will refuse. It is drawing only, never the gate -- the BFF
	// refuses the same call whether or not the control was rendered
	// (api/internal/visit/roles.go).
	const rosterState = new SectionState<VisitAssignee[] | undefined>(undefined);
	const doulas = $derived(rosterState.value);

	// Raised by the header's "Message the Client": each rise opens the compose
	// in Messages and puts focus in the Message field.
	let composeRequest = $state(0);

	async function handleMessageTheClient(event: MouseEvent) {
		if (messageBlock || !messagesLoad.hasSettled || messagesLoad.error) return;
		event.preventDefault();
		const opener = event.currentTarget as HTMLElement;
		await openSection('messages');
		await tick();
		opener.focus({ preventScroll: true });
		composeRequest += 1;
	}

	// A section is opened by its hash, through the router, so Back walks the sections.
	function openSection(id: string | undefined) {
		return goto(id ? `#${id}` : page.url.pathname + page.url.search, { reset: false });
	}

	// #909: which roster entry is the reader herself. Off the practice
	// session `practices/[practiceId]/+layout.ts` already resolved before
	// first paint -- not a second fetch of `/api/staff/session`, which
	// lands after it.
	const callerStaffId = $derived(data.session.staffId);
	// The Offers section turns on the Offers read alone, not on the roster.
	// The two happen to be the same pair of roles today (both Owner and
	// Admin), so tying Offers to `canAssignVisits` looked free -- but it
	// makes an unrelated roster outage take the Offers section down with
	// it, and it re-decides who may see Offers in a place that is not
	// about Offers. Each section answers for its own read.
	const isOffersVisible = $derived(isPracticeOwnerOrAdmin || offersState.value !== undefined);
	// #1598: nobody offers herself work, so the Offers form does not list
	// the person at the screen. The filter is on what the form is handed
	// and not on the roster: the Visit pickers read the same roster and
	// must keep her ("(you)", #909). `?.` keeps `undefined` as it is --
	// a roster that could not be read is not a roster with nobody on it
	// (#1432). Drawing only: the BFF refuses an Offer whose target is its
	// sender (offer.resolveStaffTarget).
	// #2230: nor a Doula already on it -- the work is hers already.
	const offerDoulas = $derived(
		doulas?.filter(
			(doula) =>
				doula.staffId !== callerStaffId && attachedDoulas.every((attached) => attached.staffId !== doula.staffId)
		)
	);

	// #2230: an Owner or an Admin puts a Doula on from the same Change, one
	// question and a save. GLOSSARY.md's Attachment entry: "An Admin may
	// attach an employee directly". Who is offered is the BFF's
	// visit-assignees answer (the rule its own write reads), less who is on
	// it already, so a contractor who holds neither role is not offered:
	// she goes on by an Offer. Only where somebody besides the reader could
	// be chosen is it a question; otherwise the reader keeps the one press
	// (#1598), since a question with one answer is not a question.
	const attachOptions = $derived(
		doulas === undefined || displayStatus === 'completed' || !detail.canAddDoulas
			? []
			: attachableDoulaOptions(doulas, {
					attachedStaffIds: attachedDoulas.map((doula) => doula.staffId),
					callerStaffId
				})
	);
	const isAttachQuestion = $derived(attachOptions.some((option) => option.value !== callerStaffId));
	const canChangeDoula = $derived(canAttachSelf || isAttachQuestion);
	// Said under the question only where the roster holds somebody it
	// leaves out for this reason, so the line is never about nobody.
	const hasUnlistedContractor = $derived(doulas?.some((doula) => !doula.nameable) ?? false);
	const ATTACH_GROUP = 'attach-doula';
	const attachWords = $derived(attachDoulaWords(attachedDoulas));
	// #2569: past DOULA_RADIOS_MAX the question is a select, as on Start work.
	const isAttachSelect = $derived(isDoulaSelect(attachOptions));
	function attachFieldId(): string {
		return isAttachSelect ? ATTACH_GROUP : radioFieldId(ATTACH_GROUP, attachOptions[0]!.value);
	}
	let attachChoice = $state<string | undefined>();
	const attachSubmission = new FormSubmission();

	async function handleAttachSubmit(event: SubmitEvent) {
		event.preventDefault();
		selfAttachedMessage = '';
		let isAttached = false;
		await attachSubmission.run(async () => {
			const chosen = attachOptions.find((option) => option.value === attachChoice);
			if (!chosen) {
				return [{ message: 'Select who the Doula is', targetId: attachFieldId() }];
			}
			whoIsOnOverride = await attachDoula(apiFetchWithSession, reference, chosen.value);
			openChange = undefined;
			attachChoice = undefined;
			selfAttachedMessage =
				chosen.value === callerStaffId
					? 'You are on this work.'
					: `${doulas!.find((doula) => doula.staffId === chosen.value)!.name} is on this work.`;
			isAttached = true;
		}, orThrownMessage);
		if (!isAttached) return;
		await loadOnCall();
		await loadActivity();
	}

	// #2596, #3039: taking a Doula off is "Take off" beside that Doula's name
	// in the Doulas dialog, apart from the add, and goes straight to a confirm
	// that names the act. Offered only to an Owner or an Admin where somebody
	// is on it and somebody else could hold it, so a Practice of one Doula is
	// never offered it; the endpoint refuses anyone else whatever is drawn.
	const canTakeOff = $derived(
		isPracticeOwnerOrAdmin &&
			attachedDoulas.length > 0 &&
			displayStatus !== 'completed' &&
			(attachedDoulas.length > 1 || doulas === undefined || attachOptions.length > 0)
	);
	// Where the Doulas dialog would hold one Take off and no question, the
	// header names that act and opens its confirm, not a plural list.
	const soleTakeOff = $derived(canTakeOff && !isAttachQuestion && attachedDoulas.length === 1 ? attachedDoulas[0] : undefined);
	let isTakeOffConfirmShown = $state(false);
	let takeOffChoice = $state<string | undefined>();
	let takeOffError = $state('');
	let refocusedTakeOff = $state<string | undefined>();
	const takeOffDoulaChosen = $derived(attachedDoulas.find((doula) => doula.staffId === takeOffChoice));
	const takeOffDialog = $derived(
		takeOffDoulaChosen ? takeOffWords(takeOffDoulaChosen, takeOffDoulaChosen.staffId === callerStaffId) : undefined
	);

	function openDoulaAct() {
		openAct('doula');
		if (soleTakeOff) startTakeOff(soleTakeOff.staffId);
	}

	function startTakeOff(staffId: string) {
		takeOffChoice = staffId;
		takeOffError = '';
		refocusedTakeOff = undefined;
		isTakeOffConfirmShown = true;
	}

	function closeTakeOff() {
		isTakeOffConfirmShown = false;
		takeOffChoice = undefined;
		takeOffError = '';
	}

	function cancelTakeOff() {
		refocusedTakeOff = takeOffChoice;
		closeTakeOff();
	}

	async function confirmTakeOff() {
		const doula = takeOffDoulaChosen!;
		try {
			whoIsOnOverride = await takeOffDoula(apiFetchWithSession, reference, doula.staffId);
		} catch (error) {
			takeOffError = error instanceof Error ? error.message : 'Could not take off the Doula';
			return;
		}
		isTakeOffConfirmShown = false;
		takeOffChoice = undefined;
		openChange = undefined;
		selfAttachedMessage = takenOffMessage(doula, doula.staffId === callerStaffId);
		await Promise.all([loadVisits(), loadOnCall(), loadActivity()]);
	}

	onDestroy(() => {
		for (const url of Object.values(attachmentPreviewURLs)) {
			URL.revokeObjectURL(url);
		}
		unsubscribePushMessages();
	});

	// The module fetches and returns the new object URLs; this owns
	// merging and revoking them, because only the component knows when its
	// own teardown has come.
	async function refreshAttachmentPreviews(items: Message[]) {
		Object.assign(
			attachmentPreviewURLs,
			await loadAttachmentPreviews(apiFetchWithSession, reference, items, attachmentPreviewURLs)
		);
	}

	// The Client detail hub (#494). `detail.clientId` comes straight off
	// the Engagement's own read (engagement.Detail), so no extra fetch is
	// needed to build the link.
	function clientDetailHref(): string {
		return `/practices/${page.params.practiceId}/clients/${detail!.clientId}`;
	}

	/*
	 * #3039: the header's three acts, each for the reader the BFF lets act
	 * (the flags that drew the old Change links): the due date from
	 * canWriteFact, the care phase from the BFF's statusMoves, the Doulas from
	 * canAttachSelf, the roster and the take-off rule. A contractor Doula holds
	 * none, and the endpoints refuse her whatever is drawn. A birth with no
	 * date yet can be given one, which drives On-call cover (#2118); a held
	 * date is not offered once an outcome is recorded: the header then says
	 * the birth, not a due day (ADR-0015 standing rule 1).
	 */
	const canChangeDue = $derived(
		canWriteFact && birthOutcome.birthOutcome === undefined && (Boolean(displayDueDate) || displayKind === 'birth')
	);
	const isPutOnByPress = $derived(canAttachSelf && !isAttachQuestion);
	// An Owner's or an Admin's Doulas act is chosen by the roster read (a question, a sole Take off, or the one press), so none is drawn until it has settled.
	const isRosterPending = $derived(isPracticeOwnerOrAdmin && !rosterState.hasSettled);
	const dueDialogTitle = $derived(displayDueDate ? 'Change the due date' : 'Give the due date');
	const doulaActLabel = $derived.by(() => {
		if (soleTakeOff) return 'Take off';
		return attachedDoulas.length > 0 ? 'Change' : 'Put a Doula on';
	});
	const doulaDialogTitle = $derived.by(() => {
		if (soleTakeOff) return takeOffWords(soleTakeOff, soleTakeOff.staffId === callerStaffId).title;
		return attachedDoulas.length > 0 ? 'Doulas on this work' : 'Put a Doula on';
	});
	const clientInitials = $derived.by(() => {
		const space = detail.clientDisplayName.indexOf(' ');
		return space === -1
			? { first: detail.clientDisplayName, last: '' }
			: { first: detail.clientDisplayName.slice(0, space), last: detail.clientDisplayName.slice(space + 1) };
	});

	/*
	 * #2755: the facts a reader wants on arriving, each from the read that
	 * owns it. A read that failed says so, with no link, never a state it did
	 * not read; one still on its way says nothing it does not know. Each
	 * derives from the state its section writes after a save, so a payment, a
	 * Visit or a Message re-reads its fact in place.
	 */
	const isOnCallEnded = $derived(
		displayStatus === 'completed' || birthOutcome.birthOutcome !== undefined || detail.kind === 'postpartum'
	);
	const todayInZone = $derived(dayIn(new Date(), timeZone));

	// The Invoices section's first line (#2755): what is owed, in the BFF's
	// sum; a reader served no money is told how many Invoices are open and
	// when the next is due, never an amount (ADR-0008).
	const invoiceStateLine = $derived.by((): { text: string; isOverdue: boolean } | undefined => {
		if (invoicesError || !isInvoicesSettled) return undefined;
		if (canReadContractMoney) {
			if (!owed) return undefined;
			if (owed.overdueCents > 0) {
				const since = owed.oldestOverdueOn ? ` since ${formatCalendarDayThisYear(owed.oldestOverdueOn, timeZone)}` : '';
				return { text: `${formatAmount(owed.overdueCents)} overdue${since}.`, isOverdue: true };
			}
			if (owed.owedCents > 0) {
				const due = owed.nextDueOn ? `, due ${formatCalendarDayThisYear(owed.nextDueOn, timeZone)}` : '';
				return { text: `${formatAmount(owed.owedCents)} owed${due}.`, isOverdue: false };
			}
			return { text: 'Nothing owed.', isOverdue: false };
		}
		const { openCount, overdueCount, nextDueOn } = contractorOpen;
		if (openCount === 0) return { text: 'No Invoice is open.', isOverdue: false };
		const noun = openCount === 1 ? 'Invoice' : 'Invoices';
		const late = overdueCount > 0 ? `, ${overdueCount} overdue` : '';
		const next = nextDueOn ? `, next due ${formatCalendarDayThisYear(nextDueOn, timeZone)}` : '';
		return { text: `${openCount} ${noun} open${late}${next}.`, isOverdue: overdueCount > 0 };
	});

	function clientSignInSummaryText(portalState: PortalInviteSubject, hasClientEmail: boolean): string {
		if (isClientErased) return 'the Client was erased, so nobody can be invited';
		const text = clientSignInText(portalState);
		if (isRefusedInvite(portalState)) return `${text}. ${refusedInviteWayOn}`;
		if (!hasClientEmail && !portalState.portalInviteStatus) {
			return `${text}, no email on file, so the Client cannot be invited yet`;
		}
		return text;
	}

	// #895: the BFF moves an Engagement from 'intake' to 'active' by
	// itself, in the same transaction as the Visit write, the first time a
	// Visit on it is left scheduled (ADR-0015). Neither Visit endpoint
	// answers with the Engagement's new status, so without this the hub
	// would keep reading "Getting started" -- and keep offering the manual
	// "active" move -- until somebody reloaded the page.
	//
	// It re-reads only when this write actually left an instant behind and
	// only while the page still believes the Engagement is at 'intake':
	// that is the one status the automatic move can change, so every other
	// page view pays nothing for it. A failed re-read is swallowed on
	// purpose -- the Visit write itself succeeded and is already reported,
	// and a stale label is not worth a second error message on top of it.
	// Nothing breaks if it is stale, either: the manual "Mark care as
	// active" button it leaves on screen re-requests a status the
	// Engagement already holds, which TransitionHandler treats as a no-op
	// and answers with the true status and moves -- so the page corrects
	// itself on the next click rather than meeting a refusal.
	async function refreshStatusAfterScheduling(scheduledAt: string | undefined) {
		if (!scheduledAt || displayStatus !== 'intake') return;
		try {
			const refreshed = await loadEngagement(apiFetchWithSession, reference);
			statusOverride = { status: refreshed.status, statusMoves: refreshed.statusMoves };
		} catch {
			// Left as it was; a reload reads the true status.
		}
	}

	async function loadVisits() {
		let drawnVisits = 0;
		await visitsLoad.load(() => loadVisitsPage(apiFetchWithSession, reference, ''), 'We could not load the Visits.', {
			hold: 'visits',
			apply: (first) => {
				nextVisit = first.next;
				lastVisit = first.last;
				upcomingVisits = first.upcoming;
				visits.reset({ ...first, items: first.earlier });
				drawnVisits = first.earlier.length;
			},
			canRedraw: () => !visits.isLoadingMore && visits.items.length <= drawnVisits
		});
	}

	// A kind chosen quickly twice sends two reads; only the latest one's
	// reply is drawn.
	let activityRead = 0;
	async function loadActivity() {
		const read = ++activityRead;
		const kind = activityKind;
		let drawnActivity = 0;
		await activityLoad.load(
			() => loadActivityPage(apiFetchWithSession, reference.practiceId, careNarrowing(kind)),
			'We could not load the Activity.',
			{
				hold: `activity ${kind}`,
				apply: (loaded) => {
					if (read !== activityRead) return;
					activity.reset(loaded);
					drawnActivity = loaded.items.length;
				},
				canRedraw: () => !activity.isLoadingMore && activity.items.length <= drawnActivity
			}
		);
	}

	$effect(() => {
		const kind = kindOfAddress();
		untrack(() => {
			if (kind === activityKind) return;
			activityKind = kind;
			isWholeLedgerShown = false;
			void loadActivity();
		});
	});

	function activityKindHref(kind: ActivityKind): string {
		return `${page.url.pathname}${kind === '' ? '' : `?activity=${kind}`}#activity`;
	}

	async function loadMessages() {
		await messagesLoad.load(() => loadMessagesPage<Message>(apiFetchWithSession, reference, ''), 'We could not load the Messages.', {
			hold: 'messages',
			apply: async (loaded) => {
				messages = loaded.items;
				firstShownMessageId = firstShownMessage(messages, SHOWN_MESSAGES)?.messageId;
				messagesCursor = loaded.nextCursor ?? '';
				isMessagesHasMore = loaded.hasMore;
				await refreshAttachmentPreviews(messages);
			},
			canRedraw: () => !isEarlierMessagesShown && !messagesOlder.isBusy
		});
	}

	/** #301's Staff visibility (AC4), as the Birth Plan's read view says it
	 * (#2004): whether the Client has read it since it last changed, by
	 * her name. A Care Plan instance never carries clientAcknowledgedAt,
	 * so only the Birth Plan draws this row. */
	function birthPlanReadText(instance: Instance): string {
		if (!birthPlanOffer.offersBirthPlan) return `Not shown to ${detail.clientName}`;
		return instance.clientAcknowledgedAt
			? `${detail.clientName} read it on ${formatInstant(instance.clientAcknowledgedAt, timeZone)}`
			: `${detail.clientName} has not read it yet`;
	}

	// The Engagement read says whether each record exists (#2591), so a
	// Plan or Contract not started is never asked for, which would log a 404.
	async function loadPlan(planType: PlanType) {
		const isStarted = planType === 'care_plan' ? detail.hasCarePlan : detail.hasBirthPlan;
		if (isStarted) {
			await planState[planType].load(
				() => loadInstance(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!, planType),
				'We could not load the plan.',
				{ hold: `plan ${planType}`, canRedraw: () => !shownPlanForms[planType] }
			);
		}
		planLoaded[planType] = true;
		planLoadFailed[planType] = isStarted && planState[planType].error !== '';
	}

	/*
	 * #2004: a Plan is facts first -- how far it is answered and, for the
	 * Birth Plan, whether the Client has read it -- and its questions
	 * appear only when asked, the record-page pattern the Visits and On
	 * call sections already follow. The open form edits a draft, so Cancel
	 * leaves the Plan as it was; a save returns to the facts with a status
	 * that takes focus.
	 */
	let shownPlanForms = $state<Record<PlanType, boolean>>({ care_plan: false, birth_plan: false });
	let planDraft = $state<Record<PlanType, Answers>>({ care_plan: {}, birth_plan: {} });
	let planSavedMessage = $state<Record<PlanType, string>>({ care_plan: '', birth_plan: '' });
	// #2103: the Plan whose Cancel hands focus back to its "Change the …"
	// opener, drawn again once the form has gone.
	let refocusedPlanOpener = $state<PlanType | undefined>();

	function openPlanForm(planType: PlanType) {
		refocusedPlanOpener = undefined;
		planDraft[planType] = { ...planState[planType].value?.answers };
		planSavedMessage[planType] = '';
		planState[planType].error = '';
		shownPlanForms[planType] = true;
	}

	function cancelPlanForm(planType: PlanType) {
		planState[planType].error = '';
		shownPlanForms[planType] = false;
		refocusedPlanOpener = planType;
	}

	// #3029: the Birth Plan's state as three ruled facts, in the same words
	// the one line used.
	function birthPlanFacts(instance: Instance): RecordFact[] {
		const facts: RecordFact[] = [{ label: 'Answered', value: planProgress(instance.fields, instance.answers) }];
		if (instance.lastEdited) {
			facts.push({ label: 'Last changed', value: stampText(instance.lastEdited, timeZone), isGrowing: true });
		} else if (instance.started) {
			facts.push({ label: 'Started', value: stampText(instance.started, timeZone), isGrowing: true });
		}
		facts.push({ label: 'Read', value: birthPlanReadText(instance), isGrowing: true });
		return facts;
	}

	// A new Birth Plan has nothing to read yet, so starting one opens its
	// questions at once. A new Care Plan lands on its briefing, every
	// question showing "Add".
	async function handleStartPlan(planType: PlanType) {
		const isStarted = await planState[planType].mutate(
			() => createInstance(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!, planType),
			'We could not start the plan.'
		);
		if (!isStarted) return;
		if (planType === 'birth_plan') openPlanForm(planType);
		await loadActivity();
	}

	// #3032: one Care Plan answer saved on its own, so the BFF keeps every
	// other answer as a colleague last left it.
	async function saveCarePlanAnswer(field: Field, value: FieldValue): Promise<boolean | RefusalError> {
		let refusal: RefusalError | undefined;
		const isSaved = await planState.care_plan.mutate(async () => {
			try {
				return await saveAnswer(
					refusingFetcher(apiFetchWithSession),
					page.params.practiceId!,
					page.params.engagementId!,
					'care_plan',
					field.id,
					value
				);
			} catch (error) {
				if (error instanceof RefusalError) refusal = error;
				throw error;
			}
		}, 'We could not save the answer.');
		if (refusal) {
			planState.care_plan.error = '';
			return refusal;
		}
		if (isSaved) await loadActivity();
		return isSaved;
	}

	function handlePlanAnswerChange(planType: PlanType, fieldId: string, value: unknown) {
		planDraft[planType] = setAnswer(planDraft[planType], fieldId, value);
	}

	function handlePlanToggleOption(planType: PlanType, fieldId: string, option: string) {
		planDraft[planType] = toggleMultiSelectOption(planDraft[planType], fieldId, option);
	}

	// The saved Plan is the BFF's answer, so a Staff edit's cleared
	// Birth Plan acknowledgment reads back at once.
	async function handleSavePlan(event: SubmitEvent, planType: PlanType, heading: string) {
		event.preventDefault();
		const isSaved = await planState[planType].mutate(
			() =>
				saveAnswers(
					apiFetchWithSession,
					page.params.practiceId!,
					page.params.engagementId!,
					planType,
					planDraft[planType]
				),
			'We could not save the plan.'
		);
		if (!isSaved) return;
		shownPlanForms[planType] = false;
		planSavedMessage[planType] = `${heading} saved.`;
		await loadActivity();
	}

	async function loadContractSection() {
		if (detail.hasContract) {
			await contractState.load(
				() => loadContract(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!),
				'We could not load the Contract.',
				{ hold: 'contract', canRedraw: () => !isContractFormOpen }
			);
		}
		isContractLoaded = true;
		await loadRatesWhenStartable();
	}

	// The rates decide whether a Contract can be created, so they are read
	// only while one can be: with no Contract, or with a voided one (#2260).
	// Once, however many times the Contract is voided on this page.
	async function loadRatesWhenStartable() {
		const isStartable = contractState.value === undefined || contractState.value.status === 'voided';
		if (!isStartable || ratesState.value !== undefined) return;
		await ratesState.load(
			async () => {
				const { rates } = await loadRates(apiFetchWithSession, page.params.practiceId!);
				return rates;
			},
			'We could not load the rates.',
			{ hold: 'rates' }
		);
	}

	/*
	 * #2004: the Contract is facts first -- its status and fee as rows, its
	 * text behind a disclosure -- and a Draft's merge fields appear only
	 * when asked, as a form that edits a draft, so Cancel leaves the
	 * Contract as it was. A save or a send returns to the facts with a
	 * status that takes focus.
	 */
	let isContractFormOpen = $state(false);
	let contractDraft = $state<Record<string, string>>({});
	let contractSavedMessage = $state('');
	// #2103: Cancel hands focus back to "Change the Draft Contract", drawn
	// again once the form has gone. Only Cancel sets it.
	let isContractOpenerRefocused = $state(false);

	function openContractForm() {
		isContractOpenerRefocused = false;
		contractDraft = { ...contractState.value?.values };
		contractSavedMessage = '';
		contractState.error = '';
		isContractFormOpen = true;
	}

	function cancelContractForm() {
		contractState.error = '';
		isContractFormOpen = false;
		isContractOpenerRefocused = true;
	}

	// A new Draft's merge fields are what is left to do, so creating one
	// opens them at once -- where it has any to fill.
	async function handleCreateContract() {
		const isCreated = await contractState.mutate(
			() => createContract(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!),
			'We could not create the Contract.'
		);
		if (!isCreated) return;
		if (contractEditableFields.length > 0) openContractForm();
		// "Contract drafted" is on the ledger now, under who did it.
		await loadActivity();
	}

	function handleContractValueChange(key: string, value: string) {
		contractDraft = setMergeFieldValue(contractDraft, key, value);
	}

	async function handleSaveContract(event: SubmitEvent) {
		event.preventDefault();
		const isSaved = await contractState.mutate(
			() =>
				saveContractValues(
					apiFetchWithSession,
					page.params.practiceId!,
					page.params.engagementId!,
					editableValues(contractDraft)
				),
			'We could not save the Contract.'
		);
		if (!isSaved) return;
		isContractFormOpen = false;
		contractSavedMessage = 'Contract saved.';
		await loadActivity();
	}

	async function handleSendContract() {
		contractSavedMessage = '';
		const isSent = await contractState.mutate(
			() => sendContract(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!),
			'We could not send the Contract.'
		);
		if (!isSent) return;
		contractSavedMessage = 'Contract sent.';
		await loadActivity();
	}

	// ContractStatus.svelte shows a refusal beside its button, so this one
	// throws it instead of writing contractState.error, as Void does.
	async function handleRemindContract() {
		contractSavedMessage = '';
		contractState.value = await remindContract(
			apiFetchWithSession,
			page.params.practiceId!,
			page.params.engagementId!
		);
		await loadActivity();
	}

	/* The fee as this reader may see it (ADR-0008): the Practice's price
	   where the BFF sends it, or her own agreed fee (#2003). */
	const contractFeeRows = $derived<SummaryListRow[]>(contract?.values.price ? [{ label: 'Fee', value: contract.values.price }] : []);

	// ContractStatus.svelte owns the error display for Void (it awaits
	// the onVoid callback prop itself and shows whatever it throws in its
	// confirmation) -- unlike the other Contract handlers above, this one
	// deliberately doesn't touch contractState.error.
	async function handleVoidContract() {
		if (!contractState.value) return;
		contractState.value = await voidContract(
			apiFetchWithSession,
			page.params.practiceId!,
			page.params.engagementId!
		);
		// The ledger has a new entry, and a voided Contract can be followed
		// by the next one (#2260), whose Create waits on the rates.
		await loadRatesWhenStartable();
		await loadActivity();
	}

	// #971: a Doula's own path to a void, offered exactly where
	// handleVoidContract is not (see onRequestVoid below). Same shape as
	// handleVoidContract above -- ContractStatus.svelte awaits this
	// itself and shows whatever it throws.
	async function handleRequestVoidContract(reason: string) {
		if (!contractState.value) return;
		contractState.value = await requestContractVoid(
			apiFetchWithSession,
			page.params.practiceId!,
			page.params.engagementId!,
			reason
		);
		void loadActivity();
	}

	// The Owner/Admin side of #971's ask -- same shape as
	// handleVoidContract above.
	async function handleDeclineVoidRequest(requestId: string, reason: string) {
		if (!contractState.value) return;
		contractState.value = await declineContractVoidRequest(
			apiFetchWithSession,
			page.params.practiceId!,
			page.params.engagementId!,
			requestId,
			reason
		);
		void loadActivity();
	}

	const isEarlierContractsPdf = $derived(
		!!contract?.hasSignedPdf &&
			(contract.status === 'draft' || contract.status === 'sent') &&
			(contract.earlier?.length ?? 0) > 0
	);

	// Same shape as handleVoidContract above -- ContractStatus.svelte
	// awaits this itself and shows whatever it throws (#302). Until #305
	// lands this 500s in local/CI, which is exactly what that display is
	// for.
	async function handleDownloadSignedContractPdf() {
		const blob = await downloadSignedContractPdf(
			apiFetchWithSession,
			page.params.practiceId!,
			page.params.engagementId!
		);
		triggerBlobDownload(blob, 'signed-contract.pdf');
	}

	async function loadInvoicesSection() {
		// #2094: a contractor reads each Invoice's dates and status and never
		// its money (ADR-0008, amended 2026-10-26), so the BFF answers her
		// with rows of their own; everyone else reads the list with money.
		if (canReadContractMoney) {
			await invoicesState.load(
				() => loadInvoices(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!),
				'We could not load the Invoices.',
				{
					hold: 'invoices',
					select: (read) => read.invoices,
					apply: (read) => {
						contractBilling = read.billing;
						owed = read.owed;
					}
				}
			);
		} else {
			await contractorInvoicesState.load(
				() => loadContractorInvoices(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!),
				'We could not load the Invoices.',
				{
					hold: 'contractor-invoices',
					select: (read) => read.invoices,
					apply: (read) => {
						hasUnbilledForContractor = read.hasUnbilled;
						contractorOpen = read.open;
					}
				}
			);
		}
		// #271: read alongside the Invoice list itself -- InvoiceSection
		// needs to know the current mode (or its absence) before it can
		// decide whether to show the "ask once" form.
		await billingModeState.load(
			() => loadBillingMode(apiFetchWithSession, page.params.practiceId!),
			'We could not load how this Practice bills.',
			{ hold: 'billing-mode' }
		);
		await loadMedicaidBlockRead();
	}

	async function loadMedicaidBlockRead() {
		try {
			medicaidBlock = await loadMedicaidBlock(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!);
		} catch {
			medicaidBlock = undefined;
		}
	}

	// A new Invoice splices into the list, but what is owed is the BFF's sum
	// over every open Invoice, so the fact reads it again; a read that fails
	// says so rather than keep a figure the Invoice has made wrong.
	async function refreshOwed() {
		try {
			const read = await loadInvoices(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!);
			owed = read.owed;
		} catch {
			owed = undefined;
		}
	}

	async function loadPaymentTermsSection() {
		await paymentTermsState.load(() => loadPaymentTerms(apiFetchWithSession, page.params.practiceId!), 'We could not load the payment terms.', {
			hold: 'payment-terms',
			select: (terms) => terms.netDays
		});
	}

	// Reported by InvoiceSection's onCreate prop. No catch here, same as
	// the original: a refused create is left to the component the same way
	// Void Contract is (see above). #270 removed the old connectRequired
	// gate this used to route on -- InvoiceSection now decides whether to
	// show the form at all from canClientsPay, a standing fact read up
	// front, so a create attempt reaching this function is always the
	// happy path or a genuine error. #2829: amountCents is what the form
	// asked, and absent for a contractor, whose Invoice bills what is left.
	async function handleCreateInvoice(
		chosenBillingMode?: BillingMode,
		due?: InvoiceDueChoice,
		amountCents?: number,
		notCoveredService?: string
	) {
		const invoice = await createInvoice(
			apiFetchWithSession,
			page.params.practiceId!,
			page.params.engagementId!,
			chosenBillingMode,
			due,
			amountCents,
			notCoveredService
		);
		// #2002: a contractor's 201 names no amount (RaisedInvoice), so her
		// new row is read back in her own shape (#2094) rather than spliced.
		billingModeState.value = invoice.billingMode;
		void loadActivity();
		if (canReadContractMoney) {
			invoicesState.value = [invoice, ...invoicesState.value];
			void refreshOwed();
if (contractBilling) {
				contractBilling = billingAfterRaising(contractBilling, invoice.amountCents);
			}
		} else {
			await loadInvoicesSection();
		}
	}

	// #271: reported by InvoiceSection's onRecordPayment/onVoidInvoice/
	// onWriteOffInvoice props. Each reloads the Invoice list on success --
	// unlike handleCreateInvoice's own in-place splice, a status/paid_at
	// flip is easier to re-fetch than to reconstruct from the Payment or
	// transition response alone.
	async function handleRecordPayment(
		invoiceId: string,
		input: { method: PaymentMethod; note?: string; paidOn: string }
	) {
		await recordPayment(apiFetchWithSession, page.params.practiceId!, invoiceId, input);
		void loadActivity();
		await loadInvoicesSection();
	}

	async function handleReversePayment(invoiceId: string, paymentId: string, reason: string) {
		await reversePayment(apiFetchWithSession, page.params.practiceId!, invoiceId, paymentId, reason);
		void loadActivity();
		await loadInvoicesSection();
	}

	// #1009: reloads the section afterwards, as every other money write
	// here does -- the Invoice's refundedCents is the BFF's to sum.
	async function handleRefundPayment(invoiceId: string, paymentId: string, input: RefundPaymentInput) {
		await refundPayment(apiFetchWithSession, page.params.practiceId!, invoiceId, paymentId, input);
		void loadActivity();
		await loadInvoicesSection();
	}

	async function handleVoidInvoice(invoiceId: string) {
		await voidInvoice(apiFetchWithSession, page.params.practiceId!, invoiceId);
		void loadActivity();
		await loadInvoicesSection();
	}

	async function handleWriteOffInvoice(invoiceId: string) {
		await writeOffInvoice(apiFetchWithSession, page.params.practiceId!, invoiceId);
		void loadActivity();
		await loadInvoicesSection();
	}

	// The roster, Offers and Doula fees reads are all Owner/Admin, and are
	// asked for only by one (#2601): a Doula is never sent to be refused,
	// so the section is left out rather than shown broken. The module
	// still answers undefined for a refusal, so these never throw in
	// practice, and offersState.error is never rendered (see its own
	// declaration above).
	async function loadOffersSection() {
		if (!isPracticeOwnerOrAdmin) return;
		await offersState.load(() => loadOffers(apiFetchWithSession, reference, loadEngagementOffers), '', { hold: 'offers' });
	}

	async function loadDoulaFeesSection() {
		if (!isPracticeOwnerOrAdmin) return;
		await doulaFeesState.load(
			() => loadDoulaFees(apiFetchWithSession, reference.practiceId, reference.engagementId),
			'We could not load the Doula fees.',
			{ hold: 'doula-fees' }
		);
	}

	async function handleRecordDoulaFee(attachmentId: string, input: RecordPaymentInput) {
		await recordDoulaFeePaid(apiFetchWithSession, reference.practiceId, reference.engagementId, attachmentId, input);
		void loadActivity();
		await loadDoulaFeesSection();
	}

	async function handleRemoveDoulaFee(attachmentId: string, paymentId: string, reason: string) {
		await removeDoulaFeePaid(
			apiFetchWithSession,
			reference.practiceId,
			reference.engagementId,
			attachmentId,
			paymentId,
			reason
		);
		void loadActivity();
		await loadDoulaFeesSection();
	}

	// Silent about a *refusal*, and only about a refusal: a roster read
	// this reader's role does not admit her to is her role, not a failure,
	// and loadVisitAssigneesOrNone answers it with `undefined` rather than
	// a throw. Anything else -- a 500, a dropped connection -- it
	// rethrows, and rosterState.error carries it to the Notice above the
	// Visits table, because the alternative is an Owner watching every
	// assign-shaped control on this page vanish with no reason given.
	/*
	 * Who is on call for this birth (#1093), and the two things a person
	 * changes from here: one Doula's own days, and a coverage gap.
	 *
	 * Inline rather than an organism of its own, for the reason
	 * ADR-0018's tier rule gives: this screen is its only consumer today.
	 * The moment a second surface needs it -- the roster growing an
	 * inline editor is the obvious candidate -- it becomes a component,
	 * with its own style-guide page.
	 */
	let onCall = $state<EngagementOnCall | undefined>();
	let onCallError = $state('');
	let onCallNow = $state(new Date());

	// #2755: the sections' order, settled from the Engagement read alone so
	// nothing moves when a later read lands; "Jump to" follows it.
	const isOnCallLineOnly = $derived(
		displayStatus === 'completed' || birthOutcome.birthOutcome !== undefined || detail.kind === 'postpartum'
	);
	const onCallEndedLine = $derived.by((): string => {
		if (detail.kind === 'postpartum') return 'Postpartum care has no on-call days.';
		return detail.pregnancyEndedOn
			? `On call ended on ${formatCalendarDay(detail.pregnancyEndedOn)}.`
			: 'On call has ended.';
	});
	const orderedHeadings = $derived(
		sectionOrder({
			status: detail.status,
			kind: detail.kind,
			birthOutcome: detail.birthOutcome,
			today: todayInZone,
			dueDate: detail.dueDate,
			onCallWindow: detail.onCallWindow,
			hasDoula: detail.doulas.length > 0,
			isDoulaWanted: detail.doulas.length === 0 && detail.status !== 'completed' && detail.canAddDoulas,
			hasVisits: detail.hasVisits,
			hasMessages: detail.hasMessages,
			hasInvoices: detail.hasInvoices,
			hasOffers: detail.hasOffers,
			hasContract: detail.hasContract,
			hasCarePlan: detail.hasCarePlan,
			hasBirthPlan: detail.hasBirthPlan,
			isOffersVisible,
			isDoulaFeesVisible,
			isSuperbillsVisible: isPracticeOwnerOrAdmin,
			isClaimsVisible: isPracticeOwnerOrAdmin || isDoula(data.session)
		})
	);
	const sectionContent = {
		'On call': () => (isOnCallLineOnly ? onCallEndedSection : onCallSection),
		'Birth outcome': () => birthOutcomeSection,
		Contract: () => contractSection,
		Payer: () => payerSection,
		Visits: () => visitsSection,
		'Care Plan': () => carePlanSection,
		'Birth Plan': () => birthPlanSection,
		Invoices: () => invoicesSection,
		Superbills: () => superbillsSection,
		Claims: () => claimsSection,
		Offers: () => offersSection,
		'Doula fees': () => doulaFeesSection,
		Messages: () => messagesSection,
		Activity: () => activitySection,
		Details: () => detailsSection
	} satisfies Record<SectionHeading, () => Snippet>;

	// The section list (#3022): each line is the state of a read this page
	// already makes, so nothing is asked for twice and a save re-words its line.
	const readOf = (error: string, isSettled: boolean): ReadStatus =>
		error ? 'failed' : (isSettled ? 'ready' : 'loading');
	const formatDay = (day: string) => formatCalendarDayNear(day, timeZone);
	const formatInstantDay = (instant: string) => formatDay(dayIn(new Date(instant), timeZone));
	const formatVisitDay = (instant: string) => formatCalendarWeekdayDay(dayIn(new Date(instant), timeZone), timeZone);

	function planReadStatus(planType: PlanType, hasInstance: boolean): ReadStatus {
		if (planLoaded[planType]) return !hasInstance && planLoadFailed[planType] ? 'failed' : 'ready';
		return 'loading';
	}

	function planLineFor(planType: PlanType, heading: 'Birth Plan' | 'Care Plan'): LineState {
		const instance = planState[planType].value;
		const read = planReadStatus(planType, Boolean(instance));
		const isNotNeeded = planType === 'birth_plan' && !instance && !birthPlanOffer.offersBirthPlanToStart;
		return planLine(heading, {
			read,
			progress: instance ? planProgress(instance.fields, instance.answers) : undefined,
			notNeeded: isNotNeeded ? (displayKind === 'birth' ? 'outcome' : 'postpartum') : undefined
		});
	}

	const payerInForce = $derived(payerRead.value?.find((item) => isInForce(item, todayInZone)));

	const lineStates = $derived.by((): Record<SectionHeading, LineState> => {
		const tonight = onCall ? onCall.tonight : detail.tonight;
		const startsFrom = detail.onCallWindow?.from;
		const unansweredAt = unansweredSince(messages);
		const openOffers = offers.filter((offer) => isOfferOpen(offer));
		const latestOffer = openOffers.map((offer) => offer.offeredAt).toSorted((a, b) => b.localeCompare(a))[0];
		const fees = doulaFeesState.value ?? [];
		const newestActivity = activity.items[0];
		let invoicesRead: ReadStatus = 'ready';
		if (invoicesError || (canReadContractMoney && isInvoicesSettled && !owed)) invoicesRead = 'failed';
		else if (!isInvoicesSettled) invoicesRead = 'loading';
		return {
			'On call': onCallLine({
				isUnread: onCallError !== '',
				isEnded: isOnCallEnded,
				isPostpartum: detail.kind === 'postpartum',
				endedOn: birthOutcome.pregnancyEndedOn ? formatDay(birthOutcome.pregnancyEndedOn) : undefined,
				hasDoula: attachedDoulas.length > 0,
				isDoulaWanted: displayStatus !== 'completed' && detail.canAddDoulas,
				tonight: tonight && { isNobody: tonight.isNobody, holders: tonight.holders.map((holder) => holder.name) },
				nobodyWhen: nobodyWhen(onCall?.gaps ?? [], onCallNow),
				startsOn: startsFrom && todayInZone < startsFrom ? formatDay(startsFrom) : undefined
			}),
			'Birth outcome': birthOutcomeLine({
				outcomeLabel: birthOutcome.birthOutcome ? birthOutcomeWords(birthOutcome.birthOutcome) : undefined,
				endedOn: birthOutcome.pregnancyEndedOn ? formatDay(birthOutcome.pregnancyEndedOn) : undefined
			}),
			'Birth Plan': planLineFor('birth_plan', 'Birth Plan'),
			Visits: visitsLine({
				read: readOf(visitsLoad.error, visitsLoad.hasSettled),
				hasVisits: detail.hasVisits || visits.items.length + upcomingVisits.length > 0,
				next: nextVisit?.scheduledAt
					? { day: formatVisitDay(nextVisit.scheduledAt), clock: scheduledVisitParts(nextVisit.scheduledAt, timeZone).clock }
					: undefined,
				last: lastVisit?.scheduledAt ? formatVisitDay(lastVisit.scheduledAt) : undefined
			}),
			Messages: messagesLine({
				read: readOf(messagesLoad.error, messagesLoad.hasSettled),
				hasMessages: detail.hasMessages,
				count: messages.length,
				unansweredSince: unansweredAt ? formatActivityDay(unansweredAt, timeZone) : undefined
			}),
			'Care Plan': planLineFor('care_plan', 'Care Plan'),
			Contract: contractLine({
				read: readOf(contractState.error, isContractLoaded || contractState.hasSettled),
				hasContract: detail.hasContract,
				status: contract?.status,
				signedOn: contract?.signed ? formatInstantDay(contract.signed.at) : undefined,
				sentOn: contract?.sent ? formatInstantDay(contract.sent.at) : undefined,
				hasOpenVoidRequest: (contract?.voidRequests ?? []).some((request) => request.status === 'open')
			}),
			Invoices: invoicesLine({
				read: invoicesRead,
				hasInvoices: detail.hasInvoices,
				isContractRead: isContractLoaded,
				isContractSigned: contract !== undefined && contract.status !== 'draft' && contract.status !== 'sent',
				owed: canReadContractMoney ? owed : undefined,
				open: canReadContractMoney ? undefined : contractorOpen,
				formatDay
			}),
			Payer: payerLine({
				read: payerRead.state.status === 'loaded' ? 'ready' : (payerRead.state.status === 'failed' ? 'failed' : 'loading'),
				current: payerInForce && {
					words: payerLabel(payerInForce),
					isChecked: isCheckedKind(payerInForce.kind),
					isConfirmed: payerInForce.confirmed
				}
			}),
			Superbills: superbillsLine({
				read: superbillRead.state.status === 'loaded' ? 'ready' : (superbillRead.state.status === 'failed' ? 'failed' : 'loading'),
				issuedCount: superbillRead.value?.items.filter((item) => item.status === 'issued').length ?? 0,
				draftCount: superbillRead.value?.items.filter((item) => item.status === 'draft').length ?? 0,
				isOutOfDate: superbillRead.value?.outOfDate ?? false
			}),
			Claims: claimsLine({
				read: claimsRead.state.status === 'loaded' ? 'ready' : (claimsRead.state.status === 'failed' ? 'failed' : 'loading'),
				draftCount: claimsRead.value?.filter((item) => item.status === 'draft').length ?? 0,
				sentCount: claimsRead.value?.filter((item) => item.status === 'frozen').length ?? 0
			}),
			Offers: offersLine({
				read: offersState.hasSettled ? (offersState.value === undefined ? 'failed' : 'ready') : 'loading',
				openCount: openOffers.length,
				latestSent: latestOffer ? formatInstantDay(latestOffer) : undefined
			}),
			'Doula fees': doulaFeesLine({
				read: readOf(isDoulaFeesUnread ? 'unread' : '', doulaFeesState.hasSettled),
				paid: fees.filter((fee) => fee.paid).length,
				total: fees.length
			}),
			Activity: activityLine({
				read: readOf(activityError, activityLoad.hasSettled),
				newest: newestActivity ? formatActivityTimestamp(newestActivity.createdAt, timeZone) : undefined
			}),
			Details: detailsLine({
				read: isClientRecordSettled ? (clientRecord ? 'ready' : 'failed') : 'loading',
				isErased: Boolean(clientRecord?.erasedAt),
				phone: clientRecord?.phone ? formatPhoneNumber(clientRecord.phone) : undefined // contact:ignore -- tested for presence, drawn by formatPhoneNumber
			})
		};
	});

	const ENTRY_SECTIONS: ReadonlySet<SectionHeading> = new Set(['Visits', 'Care Plan', 'Activity']);
	const CARD_SECTIONS: ReadonlySet<SectionHeading> = new Set(['Offers', 'Doula fees']);
	const isMultiDoula = $derived(hasDoulaChoice(data.session));

	// The record's page (ADR-0077): what needs an answer, then On call, then Activity. Every other section is a pane, reached from the card.
	const cover = $derived(onCall ? gapCover(onCall, timeZone, todayInZone, onCallNow) : undefined);
	const isGapLed = $derived.by(() => {
		const onCallState = lineStates['On call'];
		const isGap = !('pending' in onCallState) && onCallState.tone === 'warning';
		const isOnCallShown = !isOnCallLineOnly && orderedHeadings.includes('On call');
		return isGap && isOnCallShown && (onCall === undefined || cover !== undefined);
	});
	const GAP_HEADING = 'Nobody on call';
	const NO_DOULA_HEADING = 'No Doula';
	const gapHeading = $derived(attachedDoulas.length === 0 ? NO_DOULA_HEADING : GAP_HEADING);
	const homeHeadings = $derived.by((): SectionHeading[] => {
		const isOnCallShown = !isOnCallLineOnly && orderedHeadings.includes('On call');
		return ['Messages', ...(isOnCallShown ? ['On call' as const] : []), 'Activity'];
	});
	const orderedSections = $derived([
		...(isGapLed
			? [{ heading: gapHeading, content: gapSection, isHome: true, aside: gapAside }]
			: []),
		...[...homeHeadings, ...orderedHeadings.filter((heading) => !homeHeadings.includes(heading))].map((heading) => ({
			heading: heading as string,
			content: sectionContent[heading](),
			icon: SECTION_ICONS[heading],
			state: lineStates[heading],
			isHome: homeHeadings.includes(heading),
			...(heading === 'Messages' && { aside: messagesAside }),
			...(ENTRY_SECTIONS.has(heading) && { width: 'entries' as const }),
			...(CARD_SECTIONS.has(heading) && { capsCards: true })
		}))
	]);

	async function handleCoverDone(message: string) {
		coverMessage = message;
		await Promise.all([loadOnCall(), loadActivity(), refreshWhoIsOn()]);
	}

	const recordDescription = $derived.by(() => {
		const dueDay = displayDueDate && birthOutcome.birthOutcome === undefined ? displayDueDate : undefined;
		const weeks = dueDay ? weeksAlong(dueDay, timeZone) : undefined;
		if (!dueDay) return '';
		return weeks === undefined ? `Due ${formatCalendarDayNear(dueDay, timeZone)}` : `${weeks} weeks, due ${formatCalendarDayNear(dueDay, timeZone)}`;
	});

	const CARD_ORDER: readonly SectionHeading[] = [
		'Visits',
		'Invoices',
		'Contract',
		'Birth Plan',
		'Care Plan',
		'Payer',
		'Superbills',
		'Claims',
		'Offers',
		'Doula fees',
		'Birth outcome',
		'On call',
		'Details'
	];
	const cardRows = $derived.by((): RecordFact[] => {
		const rows: RecordFact[] = [];
		for (const heading of CARD_ORDER) {
			if (!orderedHeadings.includes(heading) || homeHeadings.includes(heading)) continue;
			if (heading === 'Birth outcome' && birthOutcome.birthOutcome === 'loss') continue;
			if (heading === 'Birth Plan' && !detail.hasBirthPlan && !birthPlanOffer.offersBirthPlanToStart) continue;
			const state = lineStates[heading];
			const isPending = 'pending' in state;
			const { value, isQuiet } = cardRowWords(heading, state);
			rows.push({
				label: heading,
				icon: SECTION_ICONS[heading],
				value,
				isQuiet,
				href: `#${sectionId(heading)}`,
				...(!isPending && state.tone === 'warning' && { tone: 'attention' as const }),
				...(!isPending && state.tone === 'error' && { tone: 'overdue' as const })
			});
		}
		rows.push({ label: 'Client record', icon: 'identification-card', value: 'Client record', href: clientDetailHref() });
		return rows;
	});

	// The section the address names, read from the URL so it is open on first paint (#3022).
	const sectionIds = $derived(orderedHeadings.map((heading) => sectionId(heading)));
	const pickedSection = $derived(sectionOfHash(page.url.hash, sectionIds));

	let narrowFrom = $state<Record<string, string>>({});
	let narrowTo = $state<Record<string, string>>({});

	function drawOnCall(panel: EngagementOnCall) {
		onCallNow = new Date();
		onCall = panel;
		onCallError = '';
		narrowFrom = Object.fromEntries(panel.doulas.map((d) => [d.staffId, d.from ?? '']));
		narrowTo = Object.fromEntries(panel.doulas.map((d) => [d.staffId, d.to ?? '']));
	}

	async function loadOnCall() {
		const key = holdKey('on-call', []);
		const held = onCall === undefined ? heldRead<EngagementOnCall>(key) : undefined;
		const writes = writesSoFar();
		if (held !== undefined) drawOnCall(held.value);
		try {
			const panel = await sharedRead(key, () =>
				loadEngagementOnCall(apiFetchWithSession, reference.practiceId, reference.engagementId)
			);
			if (held === undefined) drawOnCall(panel);
			else if (writes === writesSoFar()) {
				whenAtRest(() => {
					if (writes === writesSoFar()) drawOnCall(panel);
				});
			}
		} catch (error) {
			if (held !== undefined && !isRefusedRead(error)) {
				beginRefresh()('failed');
				return;
			}
			if (held !== undefined) dropHeld(key);
			onCallError = error instanceof Error ? error.message : 'We could not load who is on call.';
		}
	}

	const putDoulaOnWords = $derived.by(() => {
		if (!canChangeDoula || attachedDoulas.length > 0) return '';
		return isAttachQuestion ? 'Put a Doula on this birth' : 'Put yourself on this birth';
	});

	// #3039: the same act as the header's, from where the gap is read.
	function focusDoulaChange(event: MouseEvent) {
		event.preventDefault();
		if (canTakeOff || isAttachQuestion) openDoulaAct();
		else void handleAttachSelf();
	}

	async function loadRoster() {
		if (!isPracticeOwnerOrAdmin) return;
		await rosterState.load(
			() => loadVisitAssigneesOrNone(apiFetchWithSession, reference.practiceId, reference.engagementId),
			'We could not load the Practice roster, so there is nobody to pick from. Try again.',
			{ hold: 'roster' }
		);
	}

	async function handleCreateOffer(offer: NewOffer) {
		await createOffer(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!, offer);
		void loadActivity();
		const updated = await loadEngagementOffers(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!);
		if (offersState.value) offersState.value = updated;
	}

	async function handleWithdrawOffer(offerId: string) {
		await withdrawOffer(apiFetchWithSession, page.params.practiceId!, offerId);
		void loadActivity();
		const updated = await loadEngagementOffers(apiFetchWithSession, page.params.practiceId!, page.params.engagementId!);
		if (offersState.value) offersState.value = updated;
	}

	/*
	 * #1610: her record, read only to word the link to her details
	 * journey ("Add" or "Change") and to leave it off an erased record.
	 * Best-effort, and not awaited by the sections below: a lost read
	 * costs one link for one page load, and her record is one click away
	 * through "View Client".
	 */
	let clientRecord = $state<ClientDetail | undefined>();
	const homeAddress = $derived(clientRecord && !clientRecord.erasedAt ? formatAddress(clientRecord) : '');
	const hasReachableRecord = $derived(Boolean(clientRecord && !clientRecord.erasedAt));
	// Her phone is a fact, so a read that was lost is said there (#2755).
	let isClientRecordSettled = $state(false);

	// The header's call link (#3040): drawn only with a number on file and the Client not erased.
	const callNumber = $derived(clientRecord?.phone && !clientRecord.erasedAt ? formatPhoneNumber(clientRecord.phone) : undefined); // contact:ignore -- tested for presence, drawn by formatPhoneNumber
	const callAddress = $derived(clientRecord?.phone ? callHref(clientRecord.phone) : undefined); // contact:ignore -- tested for presence, a dialing address, not a drawn number
	async function loadClientRecord() {
		try {
			clientRecord = await loadClientDetail(apiFetchWithSession, page.params.practiceId!, detail.clientId);
		} catch {
			// The link stays off; the Phone fact says it could not be read.
		}
		isClientRecordSettled = true;
	}

	async function loadRosterThenOffers() {
		await loadRoster();
		await loadOffersSection();
	}

	onMount(async () => {
		void loadClientRecord();
		// The Engagement is already here, from load. The sections behind it
		// read at once and each renders as it lands (#2258); one after
		// another, a phone waited up to 0.8 s for the last. Only the Offers
		// wait, on the roster their form offers the work to.
		await Promise.all([
			loadVisits(),
			loadMessages(),
			...planSections.map((section) => loadPlan(section.type)),
			loadContractSection(),
			loadInvoicesSection(),
			loadPaymentTermsSection(),
			loadRosterThenOffers(),
			loadOnCall(),
			loadDoulaFeesSection(),
			loadActivity()
		]);

		if (isLandingOnContract) {
			await tick();
			landOnSection('contract');
			const earlierId = /^#(contract-.+)$/.exec(page.url.hash)?.[1];
			if (earlierId) document.querySelector<HTMLElement>(`#${CSS.escape(earlierId)}`)?.scrollIntoView({ block: 'start' });
		}

		// #61: an open service worker push message ("a new Message arrived
		// on this Engagement") triggers a refetch, the same content-free
		// "push wakes the client, which fetches the real content" delivery
		// ADR-0002 describes -- see push.ts's PUSH_MESSAGE_TYPE doc comment
		// for why the service worker can't just fetch this itself.
		unsubscribePushMessages = subscribeToThreadPushMessages(page.params.engagementId!, () => {
			void loadMessages();
		});
	});

	async function handleSendPortalInvite() {
		const isSent = await portalInvite.mutate(async () => {
			const created = await sendPortalInvite(apiFetchWithSession, reference);
			// #255: a fresh invite is always pending, never suppressed --
			// lifts the Contract section's block and hides this action's
			// own visibility question ("never invited") right away.
			clientPortalOverride = { portalInviteStatus: 'invited', portalInviteDelivery: 'pending', emailSuppressed: false };
			return `${location.origin}/portal/accept-invite?token=${created.inviteToken}`;
		}, 'We could not send the invitation to sign in.');
		if (isSent) await loadActivity();
	}

	// Reuses loadMessagesPage rather than re-fetching by hand: the query
	// string and the newest-first-to-oldest-first reversal are exactly the
	// same read, just prepended instead of replacing.
	async function handleLoadOlderMessages() {
		await messagesOlder.mutate(async () => {
			const older = await loadMessagesPage<Message>(apiFetchWithSession, reference, messagesCursor);
			messages = [...older.items, ...messages];
			messagesCursor = older.nextCursor ?? '';
			isMessagesHasMore = older.hasMore;
			await refreshAttachmentPreviews(messages);
		}, 'We could not load the earlier Messages.');
	}

	// The Messages already read come first, then the BFF's older pages.
	async function handleShowEarlierMessages() {
		const hasHiddenOnPage = shownMessages.length < messages.length;
		isEarlierMessagesShown = true;
		if (!hasHiddenOnPage) await handleLoadOlderMessages();
	}

	// Focus goes to the first Message it brings in, so a keyboard or screen-reader reader carries on from there.
	async function showAllMessages() {
		const firstBefore = shownMessages[0]?.messageId;
		await handleShowEarlierMessages();
		await tick();
		if (shownMessages[0]?.messageId !== firstBefore) document.querySelector<HTMLElement>('#messages li.message')?.focus();
	}

	// Throws on a refusal; MessageThread shows it against its field.
	async function sendThreadMessage(body: string, attachment: File | undefined): Promise<void> {
		const created = await sendMessage<Message>(apiFetchWithSession, reference, body, attachment);
		messages = [...messages, created];
		await refreshAttachmentPreviews([created]);
	}

	async function handleDownloadAttachment(messageId: string, filename: string) {
		await messagesDownload.mutate(async () => {
			const blob = await downloadAttachment(apiFetchWithSession, reference, messageId);
			const url = URL.createObjectURL(blob);
			const link = document.createElement('a');
			link.href = url;
			link.download = filename;
			link.click();
			URL.revokeObjectURL(url);
		}, 'We could not download the attachment.');
	}
</script>

{#snippet detailsSection()}
	<!-- #2308: the Birth outcome section links here to reopen a completed
	     Engagement before its outcome can be removed. -->
	<stack-l class="details-body" space="var(--space-6)">
		<div class="details-split">
			<!--
				#3039: the Client as a contact card. #500: the link names whose
				record it opens, joined by aria-describedby to the card's name.
				Staff-only by construction: the portal's Engagement page is a
				separate route that never imports this component (ADR-0017).
			-->
			<div class="who-card">
				<p class="who-name">
					<Avatar firstName={clientInitials.first} lastName={clientInitials.last} />
					<span id="engagement-client-name">{detail.clientDisplayName}</span>
				</p>
				<ul class="reach">
					{#if isClientRecordSettled && !clientRecord}
						<li>{@render loadFailure("the Client's details", () => void loadClientRecord())}</li>
					{/if}
					{#if hasReachableRecord && clientRecord?.email}
						<li><Link
								href="mailto:{clientRecord.email}"
								label={clientRecord.email}
								ariaLabel={`Write an email to ${clientFirstName}, ${clientRecord.email}`}
							/></li>
					{/if}
					{#if hasReachableRecord && clientRecord?.phone && callAddress}<!-- contact:ignore -- tested for presence, drawn by formatPhoneNumber below -->
						<li>
							<Link
								href={callAddress}
								label={formatPhoneNumber(clientRecord.phone)}
								ariaLabel={`Call ${clientFirstName}, ${formatPhoneNumber(clientRecord.phone)}`}
							/>
						</li>
					{/if}
					{#if homeAddress}
						<li class="address">{homeAddress}</li>
					{/if}
					<li class="portal">
						<Icon name={hasAcceptedPortalAccess ? 'user-check' : 'warning-circle'} size={20} />
						<span>Client sign-in: {clientSignInSummaryText(clientPortalState, hasClientEmailOnFile)}</span>
						{#if !hasAcceptedPortalAccess && hasClientEmailOnFile}
							<Button
								label={inviteToSignInLabel}
								variant="link"
								onClick={handleSendPortalInvite}
								loading={isSendingPortalInvite}
							/>
						{/if}
					</li>
				</ul>
				<!--
					Her other details, added from here as well as from her record
					(#1610). The journey's first Back and its save return to this
					page. Absent until her record is read, and for an erased record,
					whose edit `edit.go` refuses.
				-->
				<cluster-l space="var(--space-4)" align="center">
					<Link href={clientDetailHref()} label="View Client" describedBy="engagement-client-name" />
					{#if clientRecord && canAddDetails(clientRecord)}
						<span data-add-details>
							<Link
								href={detailsHref(page.params.practiceId!, detail!.clientId, page.params.engagementId!)}
								label={detailsLinkLabel(clientRecord)}
							/>
						</span>
					{/if}
				</cluster-l>
				<!--
					#255: an accepted Client is never offered a second invite. A
					Client with no email, or an erased one, gets the portal line
					saying so in place of the action (#270).
				-->
				{#if portalInviteError}
					<Notice variant="error" message={portalInviteError} />
				{/if}
				{#if portalInviteLink}
					<Text text={`Invited. ${detail!.clientName} has an email with the link. To share the link yourself, here it is:`} />
					<div><code>{portalInviteLink}</code></div>
				{/if}
			</div>

			<div class="beside">
				<div class="care-block">
					<Heading level={3} text="Kind of care" />
					{#if canWriteFact}
						<span class="seg" role="group" aria-label="Kind of care">
							{#each CARE_KINDS as kind (kind)}
								<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a two-part toggle holds aria-pressed and the half that is refused stays focusable, which the Button atom carries neither of (#3039); this is its one user -->
								<button
									type="button"
									aria-pressed={displayKind === kind}
									aria-disabled={kindChange.isBusy || (kind === 'birth' && isBirthRefused) ? 'true' : undefined}
									aria-describedby={kind === 'birth' && isBirthRefused ? 'care-birth-refused' : undefined}
									onclick={() => {
										if (kindChange.isBusy || (kind === 'birth' && isBirthRefused)) return;
										void handleChangeKind(kind);
									}}
								>{kindLabel(kind)}</button>
							{/each}
						</span>
						{#if isBirthRefused}
							<p class="care-note" id="care-birth-refused">Birth is not offered once a birth outcome is recorded.</p>
						{/if}
					{:else}
						<p class="care-kind">{kindLabel(displayKind)}</p>
					{/if}
					<p class="care-note" role="status">{kindChangedMessage}</p>
					{#if kindChange.error}
						<Notice variant="error" message={kindChange.error} />
					{/if}
					<p class="care-note">Started {formatInstantDay(detail.createdAt)}</p>
					{#if isEndableFromIntake}
						{@render endCareAct(directMove.isBusy)}
					{/if}
				</div>

				{#if detail.startNote}
					<figure class="quote">
						<figcaption>Note when work started</figcaption>
						<blockquote class="start-note">{detail.startNote.text}</blockquote>
						<p class="care-note">{detail.startNote.writtenBy}, {formatInstantDay(detail.startNote.writtenAt)}</p>
					</figure>
				{/if}
			</div>
		</div>
	</stack-l>
{/snippet}

{#snippet factAct(label: string, onClick: () => void, isBusy = false, isFocused = false, ariaLabel?: string, describedBy?: string)}
	<Button {label} {ariaLabel} {describedBy} variant="link" loading={isBusy} focusOnAppearing={isFocused} {onClick} />
{/snippet}

{#snippet endCareAct(isBusy: boolean)}
	{@render factAct('End care', () => void handleStatusMoveClick('completed'), isBusy, false, undefined, `${FACT_PHASE_ID} ${END_CARE_HINT_ID}`)}
{/snippet}

{#snippet phaseActs()}
	{#each headerStatusMoves as move (move)}
		{#if move === 'completed'}
			{@render endCareAct(directMove.isBusy)}
		{:else}
			{@render factAct(statusMoveLabel(move), () => void handleStatusMoveClick(move), directMove.isBusy, isReopenFocused, undefined, FACT_PHASE_ID)}
		{/if}
	{/each}
{/snippet}

{#snippet dueActs()}
	{@render factAct(displayDueDate ? 'Change' : 'Give the due date', () => openAct('due'), false, false, displayDueDate ? 'Change the due date' : undefined, FACT_DUE_ID)}
{/snippet}

{#snippet doulaActs()}
	{#if canTakeOff || isAttachQuestion}
		{@render factAct(doulaActLabel, openDoulaAct, false, false, doulaActLabel === 'Change' ? 'Change the Doulas' : undefined, FACT_DOULAS_ID)}
	{/if}
	{#if isPutOnByPress}
		{@render factAct('Put me on this work', () => void handleAttachSelf(), selfAttach.isBusy, false, undefined, FACT_DOULAS_ID)}
	{/if}
{/snippet}

{#snippet doulaActsReserved()}
	<span class="reserved" aria-hidden="true"><Button label="Change" variant="link" /></span>
{/snippet}

{#snippet actDialogs()}
	<Dialog bind:open={() => openChange === 'due', closeChangeDialog('due')} label={dueDialogTitle}>
		{#if openChange === 'due'}
			<stack-l space="var(--space-4)">
				<Heading level={2} text={dueDialogTitle} />
				<!--
					#2013: GOV.UK's date input, the boxes starting on the date
					held now. A refused date is a refused form, so the summary
					lists it and the box it is about is marked.
				-->
				<StackedForm onSubmit={handleDueSubmit}>
					{#if dueSubmission.errors.length > 0}
						<ErrorSummary errors={dueSubmission.errors} />
					{/if}
					<DateFields
						legend="New due date"
						hint="For example, 4 23 2027 for April 23, 2027."
						name={DUE_DATE_NAME}
						parts={dueParts}
						onChange={(next) => (dueParts = next)}
						error={dueRefusal?.message}
						invalidField={dueRefusal?.fields}
					/>
					<cluster-l space="var(--space-3)">
						<Button label="Save the due date" type="submit" size="sm" loading={dueSubmission.isSubmitting} />
						<Button label="Cancel" type="button" size="sm" variant="secondary" onClick={() => cancelChange('due')} />
					</cluster-l>
				</StackedForm>
			</stack-l>
		{/if}
	</Dialog>

	<Drawer bind:open={() => openChange === 'carePhase', closeChangeDialog('carePhase')} heading={endCareTitle} initialFocus="first-field">
		{#if openChange === 'carePhase'}
			<stack-l space="var(--space-4)">
				<Text text={endCareHint} />
				{#if birthOutcome.birthOutcome === undefined}
					<!--
						#2199: ADR-0015 completes no Engagement whose birth outcome
						is null (refuseUnexplainedCompletion), so she is told that
						first, in the order the rule needs, rather than after she
						has answered why it is ending. Once the outcome is recorded
						on this page, the overlaid `birthOutcome` brings the
						question in without a reload.
					-->
					<Notice variant="info" message={OUTCOME_BEFORE_COMPLETION} />
					<cluster-l space="var(--space-4)" align="center">
						<Link href="#birth-outcome" label="Record what happened" onClick={() => cancelChange('carePhase')} />
						<Button label="Cancel" type="button" size="sm" variant="secondary" onClick={() => cancelChange('carePhase')} />
					</cluster-l>
				{:else}
					<StackedForm onSubmit={handleCompleteSubmit}>
						{#if completeSubmission.errors.length > 0}
							<ErrorSummary errors={completeSubmission.errors} />
						{/if}
						<RadioGroup
							legend="Why is care ending?"
							name="ending-reason"
							options={endingReasons}
							value={completeReasonValue}
							onChange={(value) => (completeReasonValue = value)}
							error={completeSubmission.errorFor(endingReasonFieldId)}
						/>
						<LabeledField id="ending-note" label="Note (optional)">
							{#snippet children({ id, describedBy })}
								<Textarea {id} {describedBy} value={completeNoteValue} onInput={(value) => (completeNoteValue = value)} />
							{/snippet}
						</LabeledField>
						<cluster-l space="var(--space-3)">
							<Button label="End care" type="submit" size="sm" variant="destructive" loading={completeSubmission.isSubmitting} />
							<Button label="Cancel" type="button" size="sm" variant="secondary" onClick={() => cancelChange('carePhase')} />
						</cluster-l>
					</StackedForm>
				{/if}
			</stack-l>
		{/if}
	</Drawer>

	{#snippet doulaPanel()}
		{#if openChange === 'doula'}
			<stack-l space="var(--space-4)">
				{#if attachedDoulas.length > 0}
					<!--
						#2596, #3039: "Take off" beside the name goes straight to a
						confirm that names the Doula, apart from the add below, so a
						destructive button never sits beside a benign one.
					-->
					<ul class="on-work">
						{#each attachedDoulas as doula (doula.staffId)}
							<li>
								{#if takeOffDialog && isTakeOffConfirmShown && takeOffChoice === doula.staffId}
									<InPlaceConfirm
										heading={takeOffDialog.title}
										consequence={takeOffDialog.consequence}
										confirmLabel={takeOffDialog.confirm}
										error={takeOffError}
										onConfirm={confirmTakeOff}
										onCancel={soleTakeOff ? () => cancelChange('doula') : cancelTakeOff}
									/>
								{:else}
									<span id="on-work-{doula.staffId}">{doula.name}</span>
									{#if canTakeOff}
										<Button
											label="Take off"
											variant="link"
											describedBy="on-work-{doula.staffId}"
											focusOnAppearing={refocusedTakeOff === doula.staffId}
											onClick={() => startTakeOff(doula.staffId)}
										/>
									{/if}
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
				{#if isAttachQuestion}
					<!--
						#2230: which Doula, and the save.
					-->
					<StackedForm onSubmit={handleAttachSubmit}>
						{#if attachedDoulas.length > 0}
							<Heading level={3} text="Put a Doula on" />
						{/if}
						{#if attachSubmission.errors.length > 0}
							<ErrorSummary errors={attachSubmission.errors} />
						{/if}
						{#if isAttachSelect}
							<LabeledField
								id={ATTACH_GROUP}
								label={attachWords.question}
								hint={hasUnlistedContractor
									? 'A contractor is not listed: a contractor takes on work by accepting an Offer.'
									: undefined}
								error={attachSubmission.errorFor(ATTACH_GROUP)}
							>
								{#snippet children({ id, describedBy, invalid })}
									<Select
										{id}
										{describedBy}
										{invalid}
										options={attachOptions}
										placeholder="Choose a Doula"
										value={attachChoice}
										onChange={(value: string) => (attachChoice = value)}
									/>
								{/snippet}
							</LabeledField>
						{:else}
							<RadioGroup
								legend={attachWords.question}
								hint={hasUnlistedContractor
									? 'A contractor is not listed: a contractor takes on work by accepting an Offer.'
									: undefined}
								name={ATTACH_GROUP}
								options={attachOptions}
								value={attachChoice}
								onChange={(value) => (attachChoice = value)}
								error={attachSubmission.errorFor(attachFieldId())}
							/>
						{/if}
						<cluster-l space="var(--space-3)">
							<Button label={attachWords.button} type="submit" size="sm" loading={attachSubmission.isSubmitting} />
							<Button label="Cancel" type="button" size="sm" variant="secondary" onClick={() => cancelChange('doula')} />
						</cluster-l>
					</StackedForm>
				{/if}
			</stack-l>
		{/if}
	{/snippet}
	{#if soleTakeOff}
		<Dialog bind:open={() => openChange === 'doula', closeChangeDialog('doula')} label={doulaDialogTitle} initialFocus="heading">
			{@render doulaPanel()}
		</Dialog>
	{:else}
		<Drawer bind:open={() => openChange === 'doula', closeChangeDialog('doula')} heading={doulaDialogTitle}>
			{@render doulaPanel()}
		</Drawer>
	{/if}
{/snippet}
{#snippet actions()}
	<span hidden id={END_CARE_HINT_ID}>{endCareHint}</span>
	{#if !isClientErased}
		<Link href="#messages" label="Message" ariaLabel="Message the Client" variant="outline" icon="chat-circle" onClick={handleMessageTheClient} />
	{/if}
{/snippet}

{#snippet recordLead()}
	<Avatar
		size="xl"
		firstName={clientInitials.first}
		lastName={clientInitials.last}
		personId={isMultiDoula ? undefined : detail.clientId}
	/>
{/snippet}

{#snippet underTitle()}
	{@const dueDay = displayDueDate && birthOutcome.birthOutcome === undefined ? displayDueDate : undefined}
	{@const weeks = dueDay ? weeksAlong(dueDay, timeZone) : undefined}
	{@const bornOn = birthOutcome.birthOutcome === 'live_birth' ? birthOutcome.pregnancyEndedOn : undefined}
	<span class="under-title">
		<span id={FACT_DUE_ID}>
			{#if dueDay && weeks !== undefined}
				{weeks} weeks, due <time datetime={dueDay}>{formatCalendarDayNear(dueDay, timeZone)}</time>
			{:else if dueDay}
				Due <time datetime={dueDay}>{formatCalendarDayNear(dueDay, timeZone)}</time>
			{:else if bornOn}
				Born <time datetime={bornOn}>{formatCalendarDayNear(bornOn, timeZone)}</time>, {formatPostpartum(bornOn, timeZone)}
			{:else if canChangeDue}
				No due date
			{:else if birthOutcome.birthOutcome !== 'loss'}
				{engagementStatusText(displayStatus)}
			{/if}
		</span>
		{#if canChangeDue}{@render dueActs()}{/if}
	</span>
{/snippet}

{#snippet recordCard()}
	{@const hasPhaseActs = headerStatusMoves.length > 0}
	{@const hasDoulaActs = !isRosterPending && (canTakeOff || isAttachQuestion || isPutOnByPress)}
	{@const endedOn = birthOutcome.pregnancyEndedOn}
	{@const doulaFacts = attachedDoulas.length > 0 ? attachedDoulas : (displayStatus === 'completed' ? (detail.pastDoulas ?? []).map((name) => ({ staffId: undefined, name })) : [])}
	{@const doulaActs_ = (hasDoulaActs ? doulaActs : (displayStatus !== 'completed' && isRosterPending ? doulaActsReserved : undefined)) as Snippet | undefined}
	<RecordFacts
		arrangement="card"
		facts={[
			...(endedOn && birthOutcome.birthOutcome === 'loss'
				? [{ label: 'Pregnancy ended', icon: 'bookmark-simple' as const, value: `Pregnancy ended ${formatCalendarDayNear(endedOn, timeZone)}`, href: '#birth-outcome' }]
				: []),
			...(callNumber && callAddress ? [{ label: 'Phone', icon: 'phone-call' as const, value: callNumber, href: callAddress }] : []),
			...(hasPhaseActs || (displayStatus !== 'active' && displayStatus !== '')
				? [{ label: 'Care', labelId: FACT_PHASE_ID, icon: 'hand-heart' as const, value: engagementStatusText(displayStatus), isQuiet: !hasPhaseActs && (displayStatus === 'active' || displayStatus === ''), ...(hasPhaseActs && { acts: phaseActs as Snippet }) }]
				: []),
			...(doulaFacts.length > 0
				? doulaFacts.map((doula, index) => ({
						label: `Doula ${doula.name}`,
						...(index === doulaFacts.length - 1 && { labelId: FACT_DOULAS_ID }),
						avatar: { name: doula.name, personId: isMultiDoula ? doula.staffId : undefined },
						isQuiet: !isMultiDoula && (index < doulaFacts.length - 1 || !doulaActs_),
						value: doula.name,
						...(index === doulaFacts.length - 1 && doulaActs_ && { acts: doulaActs_ })
					}))
				: (displayStatus === 'completed'
					? []
					: [{ label: 'Doula', labelId: FACT_DOULAS_ID, icon: 'users' as const, value: NO_DOULA_YET_LABEL, tone: 'attention' as const, ...(doulaActs_ && { acts: doulaActs_ }) }])),
			...cardRows
		]}
	/>
{/snippet}

{#snippet recordNotices()}
	<!--
		What an act did, and what a press-only act refused. Each takes focus: the
		control she pressed went with the dialog it was in, and focus would
		otherwise fall to the document. The header is on every section, so the
		words are here and not in a pane.
	-->
	{#if directMove.error}
		<Notice variant="error" message={directMove.error} />
	{/if}
	{#if selfAttach.error}
		<Notice variant="error" message={selfAttach.error} />
	{/if}
	{#if savedMessage}
		<div bind:this={savedRegion}><Notice variant="status" message={savedMessage} isFocusedOnAppear /></div>
	{/if}
	{@render actDialogs()}
{/snippet}

{#snippet loadFailure(what: string, retry: () => void)}
	<!-- #2755: a section that could not be read says so, and reads again on request; the other sections stand. -->
	<Notice variant="error" message="We could not load {what}." />
	<div><Button label="Try again" variant="secondary" onClick={retry} /></div>
{/snippet}

{#snippet visitsSection()}
	<VisitsPane
		session={data.session}
		{reference}
		{visits}
		upcoming={upcomingVisits}
		{visitsLoad}
		{lastVisit}
		{doulas}
		rosterError={rosterState.error}
		{isClientErased}
		{erasedBecause}
		{loadFailure}
		{loadVisits}
		{loadOnCall}
		{loadActivity}
		{refreshWhoIsOn}
		{refreshStatusAfterScheduling}
	/>
{/snippet}

{#snippet birthPlanSection()}
	{@const instance = planState.birth_plan.value}
	{@const heading = 'Birth Plan'}
	{#if planLoaded.birth_plan}
		{#if planLoadFailed.birth_plan && !instance}
			{@render loadFailure(`the ${heading}`, () => loadPlan('birth_plan'))}
		{:else if instance && shownPlanForms.birth_plan}
			<StackedForm onSubmit={(event) => handleSavePlan(event, 'birth_plan', heading)}>
				<Heading level={3} text="Change the {heading}" focusOnAppearing />
				{#if planState.birth_plan.error}
					<Notice variant="error" message={planState.birth_plan.error} />
				{/if}
				<PlanInstanceForm
					fields={instance.fields}
					answers={planDraft.birth_plan}
					onAnswerChange={(fieldId, value) => handlePlanAnswerChange('birth_plan', fieldId, value)}
					onToggleOption={(fieldId, option) => handlePlanToggleOption('birth_plan', fieldId, option)}
					headingLevel={4}
				/>
				<cluster-l space="var(--space-3)">
					<Button label="Save {heading}" type="submit" loading={planState.birth_plan.isBusy} />
					<Button label="Cancel" variant="secondary" onClick={() => cancelPlanForm('birth_plan')} />
				</cluster-l>
			</StackedForm>
		{:else}
			{#if planState.birth_plan.error}
				<Notice variant="error" message={planState.birth_plan.error} />
			{/if}
			{#if instance}
				<RecordFacts facts={birthPlanFacts(instance)} />
				{#if planSavedMessage.birth_plan}
					<Notice variant="status" message={planSavedMessage.birth_plan} isFocusedOnAppear />
				{/if}
				<!-- #3029: the Birth Plan is the whole plan, folded into its parts. -->
				<PlanInstanceView fields={instance.fields} answers={instance.answers} headingLevel={3} isFolded />
				<cluster-l space="var(--space-3)">
					<!--
						#280: the reading and taking-away surface -- its own
						address. Editing stays here.
					-->
					{#if birthPlanOffer.offersBirthPlan}
						<Link href={birthPlanHref} label="Print or save as a PDF" icon="file-text" variant="outline" />
					{/if}
					<Button
						label="Change the {heading}"
						variant="secondary"
						onClick={() => openPlanForm('birth_plan')}
						focusOnAppearing={refocusedPlanOpener === 'birth_plan'}
					/>
				</cluster-l>
			{:else if !birthPlanOffer.offersBirthPlanToStart}
				<EmptyState message={displayKind === 'birth' ? NO_BIRTH_PLAN_AFTER_OUTCOME : NO_BIRTH_PLAN_ON_POSTPARTUM} />
			{:else}
				<EmptyState
					message={erasedBecause(`the ${heading} cannot be started`) ?? `The ${heading} is not started yet.`}
					action={isClientErased ? undefined : { label: `Start the ${heading}`, onClick: () => handleStartPlan('birth_plan') }}
				/>
			{/if}
		{/if}
	{:else}
		<Skeleton label="Loading the {heading}" />
	{/if}
{/snippet}

{#snippet carePlanSection()}
	<CarePlanPane
		instance={planState.care_plan.value}
		isLoaded={planLoaded.care_plan}
		isLoadFailed={planLoadFailed.care_plan}
		error={planState.care_plan.error}
		isBusy={planState.care_plan.isBusy}
		clientName={detail.clientName}
		{timeZone}
		{isClientErased}
		{erasedBecause}
		{loadFailure}
		onRetry={() => loadPlan('care_plan')}
		onStart={() => handleStartPlan('care_plan')}
		onSaveAnswer={saveCarePlanAnswer}
		onDismiss={() => (planState.care_plan.error = '')}
	/>
{/snippet}

<!--
	#1885: block over warn -- the reason a Contract cannot be created yet,
	before the click, and the way out. Until the rates are known the action
	stays withheld too: a click then could meet the same refusal. Shared by
	the first Contract and the one after a void (#2260).
-->
{#snippet contractRateBlock()}
	{#if ratesState.error}
		<Notice variant="error" message={ratesState.error} />
	{:else if isRateMissing}
		<Notice variant="info" message={noRateMessage} />
		{#if isPracticeOwnerOrAdmin}
			<Link
				href={resolve('/practices/[practiceId]/settings/rates', { practiceId: page.params.practiceId! })}
				label={`Set the ${displayKind} rate`}
			/>
		{/if}
	{/if}
{/snippet}

{#snippet yourFeeBlock()}
	{#if data.yourFee}
		<stack-l space="var(--space-3)">
			<Heading level={3} text="Your fee" />
			<Text text={YOUR_FEE_LINE} tone="muted" />
			<SummaryList rows={yourFeeRows(data.yourFee)}>
				{#snippet value(row)}
					{row.value}{#if row.note}<span class="fee-note">{row.note}</span>{/if}
				{/snippet}
			</SummaryList>
			<Heading level={3} text="The Client's Contract" />
		</stack-l>
	{/if}
{/snippet}

{#snippet contractSection()}
	{#if isContractLoaded}
		{#if detail.hasContract && !contract && contractError}
			{@render loadFailure('the Contract', loadContractSection)}
		{:else if contract && isContractFormOpen}
			<!-- #2004: a Draft's merge fields, only when asked. -->
			<StackedForm onSubmit={handleSaveContract}>
				<Heading level={3} text="Change the Draft Contract" focusOnAppearing />
				{#if contractError}
					<Notice variant="error" message={contractError} />
				{/if}
				<ContractForm
					mergeFields={contractEditableFields}
					values={contractDraft}
					readOnly={false}
					onValueChange={handleContractValueChange}
				/>
				<cluster-l space="var(--space-3)">
					<Button label="Save Contract" type="submit" loading={isContractBusy} />
					<Button label="Cancel" variant="secondary" onClick={cancelContractForm} />
				</cluster-l>
			</StackedForm>
		{:else if contract}
			{#if contractError}
				<Notice variant="error" message={contractError} />
			{/if}
			{#if contractSavedMessage}
				<Notice variant="status" message={contractSavedMessage} isFocusedOnAppear />
			{/if}
			{@render yourFeeBlock()}
			<ContractStatus
				{timeZone}
				drafted={contract.drafted}
				status={contract.status}
				clientName={detail.clientName}
				hasSignedPdf={contract.hasSignedPdf && !isEarlierContractsPdf}
				amountChangedAt={contract.amountChangedAt}
				voidRequests={contract.voidRequests}
				viewerId={data.session.staffId}
				sent={contract.sent}
				signed={contract.signed}
				openedAt={contract.openedAt}
				reminded={contract.reminded}
				canRemindOn={contract.canRemindOn}
				remindWithheld={contract.remindWithheld}
				onRemind={contract.canRemind ? handleRemindContract : undefined}
				rows={contractFeeRows}
				onVoid={isPracticeOwnerOrAdmin ? handleVoidContract : undefined}
				onDownloadPdf={canReadContractMoney ? handleDownloadSignedContractPdf : undefined}
				onRequestVoid={isPracticeOwnerOrAdmin ? undefined : handleRequestVoidContract}
				onDeclineVoidRequest={isPracticeOwnerOrAdmin ? handleDeclineVoidRequest : undefined}
				textLabel={canReadContractMoney ? 'Read the Contract text' : 'Read the Client’s Contract text'}
			>
				{#snippet acts()}
					{#if contract.status === 'draft'}
					<!--
						#258: block over warn -- a blank merge field is a legal
						document defect, so Send is withheld with the reason and
						the fields named, rather than reporting the server's
						refusal after the click. #255: a Contract sent to a
						never-invited Client would land in 'sent' with nothing able
						to move it back out, so Send waits for the portal invite --
						the same precondition PostSendContractHandler enforces. A
						withheld Send is absent, never disabled (govuk-alignment.md,
						the Button row): the Notice is the reason.
					-->
					{#if missingMergeFields.length > 0}
						<Notice
							variant="info"
							message={`Fill in every merge field before sending the Contract. Missing: ${missingMergeFields
								.map((key) => mergeFieldLabel(key))
								.join(', ')}.`}
						/>
					{:else if isInviteRefused}
						<Notice variant="info" message={refusedBeforeContractMessage} />
					{:else if hasNeverInvitedClient}
						<Notice variant="info" message={inviteBeforeContractMessage} />
					{:else if !canClientReachPortal}
						<Notice variant="info" message={newInviteBeforeContractMessage} />
					{/if}
					<cluster-l space="var(--space-3)">
						{#if missingMergeFields.length === 0 && canClientReachPortal}
							<Button label="Send Contract" onClick={handleSendContract} loading={isContractBusy} />
						{/if}
						{#if contractEditableFields.length > 0}
							<Button
								label="Change the Draft Contract"
								variant="secondary"
								onClick={openContractForm}
								focusOnAppearing={isContractOpenerRefocused}
							/>
						{/if}
					</cluster-l>
				{/if}
				{/snippet}
				{#snippet text()}
					{#if !canReadContractMoney}
						<Text
							text="This is the Contract the Client signs with the Practice. What you agreed to is listed above."
							tone="muted"
						/>
					{/if}
					<ContractView prose={contract.prose} values={contract.values} />
				{/snippet}
			</ContractStatus>
			{#if contract.earlier}
				<EarlierContracts
					earlier={contract.earlier}
					{timeZone}
					onDownloadPdf={isEarlierContractsPdf && canReadContractMoney ? handleDownloadSignedContractPdf : undefined}
				/>
			{/if}
			{#if contract.status === 'voided'}
				<!--
					#2260: a voided Contract ends nothing about the Engagement, and
					the Invoices section below says to send a new one, so the
					section offers the act its own message names, under the same
					rate gate as the first (#1885). The API allows one Contract
					that is not voided beside any number that are (#72); the new
					Draft names the voided one's signed PDF as the earlier
					Contract's (#1229). Create and void are each on the
					Engagement's activity, with who did them.
				-->
				{@render contractRateBlock()}
				{#if canCreateContract}
					<cluster-l space="var(--space-3)">
						<Button label="Create a Draft Contract" variant="secondary" onClick={handleCreateContract} />
					</cluster-l>
				{/if}
			{/if}
		{:else}
			<!--
				#2003: the reader's own agreed fee, where the drawing puts it,
				even before a Contract exists. ADR-0008 gives a contractor this
				and never the Practice's price; the BFF sends it only to the
				person whose fee it is.
			-->
			{@render yourFeeBlock()}
			{#if contractError}
				<Notice variant="error" message={contractError} />
			{/if}
			{@render contractRateBlock()}
			{#if contractInviteBlock}
				<!--
					#2146: a Client signs in the portal, so before there is a
					Contract the section says so and offers the invite beside
					Create, in the words the Draft's Send gate and the header
					already use. With no email address, the reason it cannot be
					sent takes the invite's place.
				-->
				{#if hasNeverInvitedClient && hasClientEmailOnFile}
					<EmptyState message={`No Contract yet. ${clientFirstName} has no sign-in yet.`} />
				{:else}
					<EmptyState message="No Contract yet." />
					<Notice variant="info" message={contractInviteBlock} />
				{/if}
				{#if hasClientEmailOnFile || canCreateContract}
					<cluster-l space="var(--space-3)">
						{#if hasClientEmailOnFile}
							<Button
								label={inviteToSignInLabel}
								variant="secondary"
								size="sm"
								onClick={handleSendPortalInvite}
								loading={isSendingPortalInvite}
							/>
						{/if}
						{#if canCreateContract}
							<Button label="Create a Draft Contract" variant="secondary" size="sm" onClick={handleCreateContract} />
						{/if}
					</cluster-l>
				{/if}
			{:else}
				<EmptyState
					message="No Contract yet."
					action={canCreateContract ? { label: 'Create a Draft Contract', onClick: handleCreateContract } : undefined}
				/>
			{/if}
		{/if}
	{:else}
		<Skeleton label="Loading the Contract" />
	{/if}
{/snippet}

{#snippet invoicesSection()}
	<!--
		#2146: the section stands before there is a Contract, as drawn, so
		the reader learns where money will appear and what it waits for. No
		action: there is nothing to raise an Invoice against yet.
	-->
	{#if !isContractLoaded}
		<Skeleton label="Loading the Invoices" />
	{:else if contract && contract.status !== 'draft' && contract.status !== 'sent'}
		{@render invoicesBody(contract.status)}
	{:else}
		<Text text="Invoices start once {detail.clientName} signs the Contract." />
	{/if}
{/snippet}

{#snippet payerSection()}
	<PayerSection practiceId={page.params.practiceId!} engagementId={page.params.engagementId!} read={payerRead} canWrite={canWriteFact} today={todayInZone} {timeZone} onRecorded={loadMedicaidBlockRead} />
{/snippet}

{#snippet superbillsSection()}
	<SuperbillSection practiceId={page.params.practiceId!} engagementId={page.params.engagementId!} read={superbillRead} />
{/snippet}

{#snippet claimsSection()}
	<ClaimsSection practiceId={page.params.practiceId!} engagementId={page.params.engagementId!} read={claimsRead} {timeZone} />
{/snippet}

{#snippet invoicesBody(contractStatus: string)}
	{#if invoicesError}
		{@render loadFailure('the Invoices', loadInvoicesSection)}
	{/if}
	{#if billingModeState.error}
		<Notice variant="error" message={billingModeState.error} />
	{/if}
	{#if paymentTermsState.error}
		<Notice variant="error" message={paymentTermsState.error} />
	{/if}

	<!-- #1280: InvoiceSection's own todayIsoDate reads "today" in
	     practiceTimezone with no UTC fallback (ADR-0036's own rule for a
	     zone that will not load), so it waits here for a real zone name
	     rather than mounting with '' and throwing on its own first date
	     computation. A still-loading or failed read leaves this gap
	     blank; the Notice above already says why. -->
	{#if invoiceStateLine && !canReadContractMoney}
		<p class="state-line" class:overdue={invoiceStateLine.isOverdue}>
			{#if invoiceStateLine.isOverdue}<Icon name="warning-circle" size={16} />{/if}
			{invoiceStateLine.text}
		</p>
	{/if}
	{#if paymentTermsDays > 0 && isInvoicesSettled && !invoicesError}
		<stack-l class="frame invoices-table">
		<InvoiceSection
			{invoices}
			{contractStatus}
			clientName={detail.clientName}
			{billingMode}
			clientsCanPay={canClientsPay}
			hasClientEmail={hasClientEmailOnFile}
			createRefusal={erasedBecause('no Invoice can be created')}
			isOwner={isPracticeOwner}
			isOwnerOrAdmin={isPracticeOwnerOrAdmin}
			canReadInvoiceMoney={canReadContractMoney}
			contractorInvoices={contractorInvoicesState.value}
			billing={contractBilling}
			{owed}
			hasUnbilled={hasUnbilledForContractor}
			{practiceTimezone}
			{paymentTermsDays}
			engagementKind={detail.kind}
			engagementDueDate={displayDueDate}
			{paymentsSettingsHref}
			{landOnInvoiceId}
			onCreate={handleCreateInvoice}
			{medicaidBlock}
			onCreateNotCovered={(service) => handleCreateInvoice(undefined, undefined, undefined, service)}
			onRecordPayment={handleRecordPayment}
			onReversePayment={handleReversePayment}
			onRefundPayment={handleRefundPayment}
			onVoidInvoice={handleVoidInvoice}
			onWriteOffInvoice={handleWriteOffInvoice}
		/>
		</stack-l>
	{:else if !paymentTermsState.error && !invoicesError}
		<Skeleton label="Loading the Invoices" />
	{/if}
{/snippet}

{#snippet offersSection()}
	<!--
		The roster without the reader (#1598, offerDoulas), and otherwise
		as it is, not `doulas ?? []` (#1432): an empty list
		tells the form that there is no one to offer the work to, and
		`undefined` tells it that the read failed. The other two meanings of
		`undefined` do not reach this section. A refused read is a reader
		who is not an Owner or Admin, and the Offers read refuses her at
		the same gate (`staffauth.OwnerAndAdmin` on both), so the section
		is not drawn. A read still in flight cannot be seen here either:
		onMount awaits loadRoster before loadOffersSection, and this
		section is drawn only once the Offers have landed.
	-->
	{#if !offersState.hasSettled}
		<Skeleton label="Loading the Offers" />
	{:else if offersState.value === undefined}
		<!-- The section stands before its read lands for an Owner or an
		     Admin (#2258), whom the read never refuses, so nothing back is
		     a failure, said as Doula fees says one. -->
		{@render loadFailure('the Offers', loadOffersSection)}
	{:else}
	<OfferSection
		{timeZone}
		{offers}
		doulas={offerDoulas}
		clientName={detail!.clientName}
		dueDate={displayDueDate ?? ''}
		onCreate={handleCreateOffer}
		onWithdraw={handleWithdrawOffer}
		createRefusal={erasedBecause('this work cannot be offered') ??
			(displayStatus === 'completed' ? 'Care is complete, so this work cannot be offered.' : undefined)}
	/>
	{/if}
{/snippet}

{#snippet doulaFeesSection()}
	<!-- The date paid reads "today" in the Practice's zone, so the section
	     waits for it, as InvoiceSection does. -->
	{#if !doulaFeesState.hasSettled}
		<Skeleton label="Loading the Doula fees" />
	{:else if isDoulaFeesUnread}
		{@render loadFailure('the Doula fees', loadDoulaFeesSection)}
	{:else}
		<DoulaFeeSection
			fees={doulaFeesState.value ?? []}
			{doulasWithoutFee}
			{practiceTimezone}
			onRecord={handleRecordDoulaFee}
			onRemove={handleRemoveDoulaFee}
		/>
	{/if}
{/snippet}

{#snippet messagesSection()}
	<!--
		#2104: the thread's two facts ahead of it, as drawn -- the newest
		message, and whether the Client is waiting on a reply (GLOSSARY.md,
		Unanswered). Unanswered is a row only while it is true.
	-->
	{#if !messagesLoad.hasSettled}
		<Skeleton label="Loading the Messages" />
	{:else if messagesLoad.error}
		{@render loadFailure('the Messages', loadMessages)}
	{/if}
	{#if messagesLoad.hasSettled && !messagesLoad.error && isInviteLeadMerged}
		<EmptyState
			message={`No Messages yet. ${detail.clientName} has not set up Client sign-in yet.`}
			action={{ label: inviteToSignInLabel, onClick: handleSendPortalInvite }}
		/>
	{:else if messagesLoad.hasSettled && !messagesLoad.error}
	<MessageThread
		{timeZone}
		messages={shownMessages}
		error={messagesError}
		hasMore={false}
		isLoadingOlder={isLoadingOlderMessages}
		onLoadOlder={handleShowEarlierMessages}
		onSend={sendThreadMessage}
		onDownloadAttachment={handleDownloadAttachment}
		{attachmentPreviewURLs}
		ownSide="staff"
		replyLabel={`Message ${detail.clientName.split(' ', 1)[0]}`}
		emptyMessage=""
		{composeRequest}
		landsOnNewest={false}
		isDocked={false}
		cannotSendReason={messageBlock}
	/>
	{/if}
	<!-- The way out the block names, beside it (#2004). -->
	{#if messageBlock && hasNeverInvitedClient && hasClientEmailOnFile && !isInviteLeadMerged}
		<div>
			<Button
				label={inviteToSignInLabel}
				variant="secondary"
				onClick={handleSendPortalInvite}
				loading={isSendingPortalInvite}
			/>
		</div>
	{/if}
{/snippet}

<!--
	#486 AC4: the brief's ledger treatment -- a meta date column, the event
	in body text, the actor muted. Last in `sections` (below), matching the
	design brief's #433 amendment: it sits low on every page it appears on.
-->
{#snippet onCallSection()}
	<OnCallPane
		session={data.session}
		{reference}
		clientName={detail.clientDisplayName}
		clientId={detail.clientId}
		dueDate={displayDueDate}
		description={recordDescription}
		isSolo={!isMultiDoula}
		{onCall}
		{onCallError}
		{todayInZone}
		now={onCallNow}
		{isAttachQuestion}
		{putDoulaOnWords}
		bind:narrowFrom
		bind:narrowTo
		{loadFailure}
		{loadOnCall}
		{loadActivity}
		onPutDoulaOn={focusDoulaChange}
		onFilled={handleCoverDone}
		onGiveDueDate={() => openAct('due')}
		canGiveDueDate={canWriteFact}
		isDoulaWanted={displayStatus !== 'completed' && detail.canAddDoulas && attachedDoulas.length === 0}
	/>
{/snippet}

{#snippet gapSection()}
	{#if onCall && cover}
		<OnCallGap
			session={data.session}
			{reference}
			clientName={detail.clientDisplayName}
			dueDate={displayDueDate}
			description={recordDescription}
			{onCall}
			{cover}
			now={onCallNow}
			onDone={handleCoverDone}
		/>
	{:else if !onCall}
		<Skeleton variant="row" lines={2} label="Loading who is on call" />
	{/if}
{/snippet}

{#snippet gapAside()}
	{#if cover}<span class="gap-when">{cover.when}</span>{/if}
{/snippet}

{#snippet messagesAside()}
	{#if hasEarlierMessages}
		<Button label="All messages" variant="link" onClick={showAllMessages} />
	{/if}
{/snippet}

{#snippet birthOutcomeSection()}
	<BirthOutcomeSection
		outcome={birthOutcome.birthOutcome}
		endedOn={birthOutcome.pregnancyEndedOn}
		kind={displayKind}
		recordedBy={birthOutcome.birthOutcomeRecordedBy}
		recordedOn={birthOutcome.birthOutcomeRecordedAt ? formatInstantDay(birthOutcome.birthOutcomeRecordedAt) : undefined}
		canRecord={canWriteFact}
		canCorrect={isPracticeOwner}
		onReopen={displayStatus === 'completed' ? focusReopen : undefined}
		onRecord={handleRecordBirthOutcome}
	/>
{/snippet}

{#snippet activitySection()}
	<!-- #2755: the kinds are the BFF's (?kind=), each re-reading the first page; the entries drawn stay until the new ones land (#3624). -->
	{@const isActivityReady = activityLoad.hasSettled && !activityError}
	<stack-l space="var(--space-4)">
		{#if isSearchShown({ count: activity.items.length, hasNextPage: activity.hasMore, isSearching: activityKind !== '' })}
			<FilterRow action={page.url.pathname} label="Which activity">
				{#each ACTIVITY_CARE_KINDS.filter((option) => isMultiDoula || option.kind !== 'doulas') as option (option.kind)}
					<Link
						href={activityKindHref(option.kind)}
						label={option.label}
						variant="chip"
						current={option.kind === activityKind ? 'true' : false}
						onClick={(event) => {
							event.preventDefault();
							void goto(activityKindHref(option.kind), { reset: false });
						}}
					/>
				{/each}
			</FilterRow>
		{/if}
		{#if isActivityReady && shownActivity.length > 0}
			<ActivityEntries
				size="moments"
				folds
				entries={shownActivity.map((row) =>
					entryView(row, { here: { practiceId: reference.practiceId, engagementId: reference.engagementId }, zone: timeZone, viewerId: callerStaffId })
				)}
			/>
		{/if}
		{#if !activityLoad.hasSettled}
			<Skeleton label="Loading the Activity" />
		{:else if activityError}
			{@render loadFailure('the Activity', loadActivity)}
		{:else if shownActivity.length === 0}
			<EmptyState message={activityKind === '' ? 'Nothing has happened yet.' : 'Nothing of this kind yet.'} />
		{/if}
		{#if isActivityReady}
			{#if activity.loadMoreError}
				<Notice variant="error" message={activity.loadMoreError} />
			{/if}
			{#if hasMoreActivity}
				<div>
					<Button
						label={activity.loadMoreError ? 'Try again' : 'Load more'}
						variant="secondary"
						loading={activity.isLoadingMore}
						onClick={showMoreActivity}
					/>
				</div>
			{/if}
		{/if}
	</stack-l>
{/snippet}

{#snippet onCallEndedSection()}
	<Text text={onCallEndedLine} />
{/snippet}

<!--
	Archetype D, ADR-0018. Offers is Owner/Admin-only, which is why
	`sections` is a typed array and not a run of named regions.

	The order (#2146, #2755) follows the care phase and is settled from the
	Engagement read alone (sectionOrder.ts), so it is right on first paint
	and nothing moves when a later read lands. Every section shows even when
	empty (#2015): Invoices before a Contract says what it waits for.
-->
<!-- #1611, #1710: a save that leads here says what it did, such as
     "Work with Pat started." at the end of a new Client's flow. -->
<RecordDetail
	title={detail.clientDisplayName}
	{outcome}
	lead={recordLead}
	{underTitle}
	statusLine={recordNotices}
	{actions}
	sections={orderedSections}
	recordPage={{
		picked: pickedSection,
		card: recordCard,
		cardLabel: 'Facts',
		backLabel: detail.clientDisplayName,
		pendingFacts: 9,
		pendingHome: ['Messages', 'On call', 'Activity'],
		onPick: (id) => void openSection(id)
	}}
/>

<style>
	.under-title {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--space-3);
		color: var(--color-on-surface-variant);
		font-weight: var(--font-weight-normal);
	}

	.gap-when {
		color: var(--color-warning);
		font-weight: var(--font-weight-semibold);
	}

	.fee-note {
		display: block;
		color: var(--color-on-surface-muted);
		font-weight: var(--font-weight-normal);
	}

	.reserved {
		visibility: hidden;
	}

	.details-split {
		display: grid;
		/* tokens:ignore -- the narrowest a card or the care block is drawn beside the other, chosen against a real Client's contact lines (#3039); no spacing token is that wide. */
		grid-template-columns: repeat(auto-fit, minmax(min(19rem, 100%), 1fr));
		gap: var(--space-6);
		align-items: start;
	}

	.beside {
		display: grid;
		gap: var(--space-6);
	}

	.who-card {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		padding: var(--space-4);
		background-color: var(--color-surface-container);
		border-radius: var(--radius);
	}

	.who-card > cluster-l {
		margin-block-start: var(--space-1);
	}

	.who-name {
		display: flex;
		gap: var(--space-3);
		align-items: center;
		margin: 0;
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
		overflow-wrap: anywhere;
	}

	.reach,
	.on-work {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
		overflow-wrap: anywhere;
	}

	.reach {
		gap: 0;
	}

	.reach > li {
		min-block-size: var(--hit-target-min);
		min-inline-size: 0;
	}

	.reach > li:not(.portal) {
		display: flex;
		align-items: center;
	}

	.reach > li.address {
		min-block-size: 0;
		padding-block: calc((var(--hit-target-min) - 1lh) / 2);
	}

	.portal {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--space-1) var(--space-2);
		align-items: center;
		margin-block-start: var(--space-3);
	}

	.portal > :global(:nth-child(n + 3)) {
		grid-column: 2;
		justify-self: start;
	}

	.on-work li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		align-items: baseline;
	}

	.care-block {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
	}

	.care-kind,
	.care-note {
		margin: 0;
	}

	.care-note {
		color: var(--color-on-surface-variant);
	}

	.seg {
		display: inline-flex;
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius);
		overflow: hidden;
	}

	.seg button {
		min-block-size: var(--hit-target-min);
		min-inline-size: var(--hit-target-min);
		padding-inline: var(--space-4);
		font: inherit;
		color: var(--color-on-surface);
		cursor: pointer;
		background: none;
		border: 0;
	}

	.seg button[aria-pressed='true'] {
		font-weight: var(--font-weight-semibold);
		color: var(--color-on-primary);
		background-color: var(--color-primary);
	}

	.seg button[aria-disabled='true']:not([aria-pressed='true']) {
		color: var(--color-on-surface-muted);
		cursor: not-allowed;
	}

	.quote {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		max-inline-size: var(--measure);
		padding-inline-start: var(--space-4);
		border-inline-start: var(--border-active) solid var(--color-outline-variant);
	}

	.quote figcaption {
		color: var(--color-on-surface-variant);
	}

	/* A section's first line where its state needs a tone beside the words
	   (the Invoices'; red is for overdue, DESIGN.md's One Meaning Per Hue). */
	.state-line {
		margin: 0;
		max-inline-size: var(--measure);
		font-size: var(--text-body-size);
		line-height: var(--text-body-leading);
	}

	.state-line.overdue {
		color: var(--color-error);
	}

	.state-line > :global(svg) {
		vertical-align: text-bottom;
		margin-inline-end: var(--space-1);
	}

	.start-note {
		margin: 0;
		max-inline-size: var(--measure);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.invoices-table {
		/* tokens:ignore -- the figures strip and the Invoice cards end at one edge, the width a contractor's table needs. */
		max-inline-size: 45.5rem;
	}

	.invoices-table > :global(*:not(.frame, .column, .strip, dialog)) {
		max-inline-size: var(--measure);
	}

</style>
