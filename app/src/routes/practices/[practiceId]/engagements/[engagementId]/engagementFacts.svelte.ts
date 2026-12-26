import type { EngagementSummary } from '#lib/engagementDetail.js';

export type EngagementSection =
	| 'activity'
	| 'attachmentPreviews'
	| 'contract'
	| 'doulaFees'
	| 'hours'
	| 'invoices'
	| 'medicaidBlock'
	| 'messages'
	| 'offers'
	| 'onCall'
	| 'owed'
	| 'rates'
	| 'roster'
	| 'superbills'
	| 'visitRequests'
	| 'visits';

type Stale = EngagementSection | 'engagement' | 'engagementAtIntake';

/*
 * What each write makes stale. The first name is what `changed` waits for.
 * 'engagement' is the Engagement itself; 'engagementAtIntake' is the
 * Engagement while it is at intake, the one state a scheduled Visit moves it
 * out of (ADR-0015).
 */
const STALE = {
	statusChanged: ['engagement', 'visits', 'hours', 'onCall', 'doulaFees', 'offers', 'roster', 'visitRequests', 'activity'],
	birthOutcomeRecorded: ['engagement', 'visits', 'onCall', 'activity'],
	kindChanged: ['engagement', 'onCall', 'hours', 'activity'],
	dueDateChanged: ['onCall', 'activity'],
	careLengthChanged: ['activity'],
	doulaAttached: ['onCall', 'visits', 'activity'],
	doulaTakenOff: ['visits', 'hours', 'onCall', 'doulaFees', 'roster', 'activity'],
	coverArranged: ['onCall', 'engagement', 'visits', 'offers', 'activity'],
	onCallChanged: ['onCall', 'activity'],
	visitAdded: ['visits', 'hours', 'engagement', 'onCall', 'activity'],
	visitMoved: ['visits', 'hours', 'engagementAtIntake', 'activity'],
	visitChanged: ['visits', 'hours', 'activity'],
	visitHoursChanged: ['hours', 'visits', 'activity'],
	visitReassigned: ['visits', 'hours', 'engagement', 'onCall', 'activity'],
	visitRequestAnswered: ['visits', 'hours', 'engagement', 'onCall', 'visitRequests', 'activity'],
	visitRequestReplied: ['messages', 'visitRequests', 'activity'],
	visitRequestMovedOn: ['visitRequests'],
	visitListChanged: ['visits', 'activity'],
	visitListMovedOn: ['visits'],
	messageSent: ['attachmentPreviews'],
	portalInviteSent: ['activity'],
	planChanged: ['activity'],
	contractChanged: ['activity'],
	contractHoursMoved: ['hours', 'invoices', 'activity'],
	contractVoided: ['rates', 'invoices', 'hours', 'activity'],
	invoiceRaised: ['owed', 'contract', 'activity'],
	paymentChanged: ['invoices', 'contract', 'hours', 'superbills', 'activity'],
	invoiceClosed: ['invoices', 'contract', 'activity'],
	invoiceReminded: ['invoices', 'activity'],
	doulaFeeChanged: ['doulaFees', 'activity'],
	offerChanged: ['offers', 'activity'],
	offerBooked: ['offers', 'engagement', 'visits', 'onCall', 'doulaFees', 'activity'],
	payerChanged: ['medicaidBlock', 'activity'],
	superbillVoided: ['activity']
} as const satisfies Record<string, readonly Stale[]>;

export type EngagementChange = keyof typeof STALE;

type SectionReads = Partial<Record<EngagementSection, () => unknown>>;

/**
 * One Engagement as it stands on its record, and what each write there makes
 * stale. A write says what changed, with what its own answer said of the
 * Engagement; the sections that have to be read again follow from that.
 */
export class EngagementFacts {
	readonly #opened: () => EngagementSummary;
	readonly #readEngagement: () => Promise<EngagementSummary>;
	#reads: SectionReads = {};
	#fresh = $state.raw<EngagementSummary>();
	#written = $state.raw<Partial<EngagementSummary>>({});
	#writtenSinceRead: Partial<EngagementSummary> = {};
	#latestRead = 0;
	#current = $derived.by((): EngagementSummary => ({ ...(this.#fresh ?? this.#opened()), ...this.#written }));

	constructor(opened: () => EngagementSummary, readEngagement: () => Promise<EngagementSummary>) {
		this.#opened = opened;
		this.#readEngagement = readEngagement;
	}

	async #read(stale: Stale, written: Partial<EngagementSummary>): Promise<void> {
		if (stale === 'engagementAtIntake' && this.#current.status !== 'intake') return;
		try {
			await (stale === 'engagement' || stale === 'engagementAtIntake'
				? this.#readAgain(written)
				: this.#reads[stale]?.());
		} catch {
			// Each section says its own failure; the write is not one.
		}
	}

	async #readAgain(written: Partial<EngagementSummary>): Promise<void> {
		const turn = ++this.#latestRead;
		this.#writtenSinceRead = { ...written };
		const fresh = await this.#readEngagement();
		if (turn !== this.#latestRead) return;
		this.#fresh = fresh;
		this.#written = this.#writtenSinceRead;
	}

	/**
	The Engagement as first opened, which the section order is fixed from.
	*/
	get opened(): EngagementSummary {
		return this.#opened();
	}

	get current(): EngagementSummary {
		return this.#current;
	}

	/**
	How each section on the record is read again.
	*/
	reads(reads: SectionReads): void {
		Object.assign(this.#reads, reads);
	}

	/**
	 * Resolves once the first section the change makes stale has been read,
	 * and never rejects: the write has already succeeded.
	 */
	async changed(change: EngagementChange, written: Partial<EngagementSummary> = {}): Promise<void> {
		this.#written = { ...this.#written, ...written };
		Object.assign(this.#writtenSinceRead, written);
		const reads = STALE[change].map((stale) => this.#read(stale, written));
		await reads[0];
	}
}
