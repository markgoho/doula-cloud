import { SvelteDate } from 'svelte/reactivity';
import { apiFetchWithSession } from '#lib/api.js';
import { formatCalendarDay, formatCalendarDayNear, weeksAlong } from '#lib/dates.js';
import { clearGap, loadEngagementOnCall, nobodyWhen, saveGap, saveNarrowing, type EngagementOnCall, type GapDraft } from '#lib/onCall.js';
import { hasDoulaChoice } from '#lib/roles.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import { dayIn } from '#lib/zonedTime.js';
import type { PageData } from './$types';
import type { EngagementFacts } from './engagementFacts.svelte.js';
import { gapCover } from './onCallGap.js';
import { onCallLine, type LineState } from './sectionLines.js';

/**
What the record's screen has that On call draws with, or does on its behalf.
*/
export interface OnCallScreen {
	facts: Pick<EngagementFacts, 'current' | 'changed' | 'reads'>;
	session: () => PageData['session'];
	reference: () => { practiceId: string; engagementId: string };
	isAttachQuestion: () => boolean;
	canGiveDueDate: () => boolean;
	giveDueDate: () => void;
	putDoulaOn: (event: MouseEvent) => void;
	say: (message: string) => void;
}

/**
 * One birth's On call on the Engagement record: its read, its writes, its
 * line in the section list and the gap that leads the page. Made by the
 * screen, so it stands while the section is closed.
 */
export class OnCallSection {
	readonly #screen: OnCallScreen;
	readonly #read = new SectionState<EngagementOnCall | undefined>(undefined);
	#wasUnread = $state(false);
	readonly #today = $derived.by(() => dayIn(new SvelteDate(Date.now()), this.session.timezone));
	// The instant the panel is drawn against, taken again for each panel read.
	readonly #now = $derived.by(() => {
		void this.panel;
		return new SvelteDate(Date.now());
	});

	readonly #isEnded = $derived.by(() => {
		const { status, birthOutcome, kind } = this.#screen.facts.current;
		return status === 'completed' || birthOutcome !== undefined || kind === 'postpartum';
	});

	readonly #line = $derived.by((): LineState => {
		const detail = this.#screen.facts.current;
		const panel = this.panel;
		const tonight = panel ? panel.tonight : detail.tonight;
		const startsFrom = panel ? panel.window?.start : detail.onCallWindow?.from;
		const sayDay = (day: string) => formatCalendarDayNear(day, this.session.timezone);
		return onCallLine({
			isUnread: this.isUnread,
			isEnded: this.#isEnded,
			isPostpartum: detail.kind === 'postpartum',
			endedOn: detail.pregnancyEndedOn ? sayDay(detail.pregnancyEndedOn) : undefined,
			hasDoula: detail.doulas.length > 0,
			isDoulaWanted: detail.status !== 'completed' && detail.canAddDoulas,
			tonight: tonight && { isNobody: tonight.isNobody, holders: tonight.holders.map((holder) => holder.name) },
			nobodyWhen: nobodyWhen(panel?.gaps ?? [], this.#now),
			startsOn: startsFrom && this.#today < startsFrom ? sayDay(startsFrom) : undefined
		});
	});

	readonly #cover = $derived(
		this.panel ? gapCover(this.panel, this.session.timezone, this.#today, this.#now) : undefined
	);

	coverDone = async (message: string): Promise<void> => {
		this.#screen.say(message);
		await this.#screen.facts.changed('coverArranged');
	};

	constructor(screen: OnCallScreen) {
		this.#screen = screen;
		screen.facts.reads({ onCall: () => this.load() });
	}

	async load(): Promise<void> {
		// A retry keeps saying it failed until it lands.
		this.#wasUnread = this.isUnread;
		const { practiceId, engagementId } = this.reference;
		await this.#read.load(
			() => loadEngagementOnCall(apiFetchWithSession, practiceId, engagementId),
			'We could not load who is on call.',
			{ hold: 'on-call' }
		);
	}

	get panel(): EngagementOnCall | undefined {
		return this.#read.value;
	}

	get isUnread(): boolean {
		return this.#read.error !== '' || (this.#wasUnread && this.#read.isBusy);
	}

	get now(): Date {
		return this.#now;
	}

	get today(): string {
		return this.#today;
	}

	get session(): PageData['session'] {
		return this.#screen.session();
	}

	get reference(): { practiceId: string; engagementId: string } {
		return this.#screen.reference();
	}

	get clientName(): string {
		return this.#screen.facts.current.clientDisplayName;
	}

	get clientId(): string {
		return this.#screen.facts.current.clientId;
	}

	get dueDate(): string | undefined {
		return this.#screen.facts.current.dueDate;
	}

	/**
	The one line under the Client's name a drawer opened from here repeats.
	*/
	get description(): string {
		const { dueDate, birthOutcome } = this.#screen.facts.current;
		if (!dueDate || birthOutcome !== undefined) return '';
		const weeks = weeksAlong(dueDate, this.session.timezone);
		const due = formatCalendarDayNear(dueDate, this.session.timezone);
		return weeks === undefined ? `Due ${due}` : `${weeks} weeks, due ${due}`;
	}

	get isSolo(): boolean {
		return !hasDoulaChoice(this.session);
	}

	get isEnded(): boolean {
		return this.#isEnded;
	}

	get endedWords(): string {
		const { kind, pregnancyEndedOn } = this.#screen.facts.current;
		if (kind === 'postpartum') return 'Postpartum care has no on-call days.';
		return pregnancyEndedOn ? `On call ended on ${formatCalendarDay(pregnancyEndedOn)}.` : 'On call has ended.';
	}

	get line(): LineState {
		return this.#line;
	}

	/**
	Whether nobody holds the birth, so the gap leads the record.
	*/
	get leadsWithGap(): boolean {
		const line = this.#line;
		const isGap = !('pending' in line) && line.tone === 'warning';
		return isGap && !this.#isEnded && (this.panel === undefined || this.#cover !== undefined);
	}

	get gapHeading(): string {
		return this.#screen.facts.current.doulas.length === 0 ? 'No Doula' : 'Nobody on call';
	}

	get gapWhen(): string | undefined {
		return this.#cover?.when;
	}

	/**
	What `OnCallGap` is drawn with, while there is a gap to draw.
	*/
	get gap() {
		const onCall = this.panel;
		const cover = this.#cover;
		if (!onCall || !cover) return;
		return {
			session: this.session,
			reference: this.reference,
			clientName: this.clientName,
			dueDate: this.dueDate,
			description: this.description,
			onCall,
			cover,
			now: this.#now,
			onDone: this.coverDone
		};
	}

	get isAttachQuestion(): boolean {
		return this.#screen.isAttachQuestion();
	}

	get putDoulaOnWords(): string {
		const { canAttachSelf, doulas } = this.#screen.facts.current;
		if ((!canAttachSelf && !this.isAttachQuestion) || doulas.length > 0) return '';
		return this.isAttachQuestion ? 'Add a Doula' : 'Add yourself';
	}

	get isDoulaWanted(): boolean {
		const { status, canAddDoulas, doulas } = this.#screen.facts.current;
		return status !== 'completed' && canAddDoulas && doulas.length === 0;
	}

	get canGiveDueDate(): boolean {
		return this.#screen.canGiveDueDate();
	}

	giveDueDate(): void {
		this.#screen.giveDueDate();
	}

	putDoulaOn(event: MouseEvent): void {
		this.#screen.putDoulaOn(event);
	}

	// The writes send and no more: the drawer closes before the record is read again.
	async recordGap(draft: GapDraft, gapId?: string): Promise<void> {
		const { practiceId, engagementId } = this.reference;
		await saveGap(apiFetchWithSession, practiceId, engagementId, draft, gapId);
	}

	async removeGap(gapId: string): Promise<void> {
		const { practiceId, engagementId } = this.reference;
		await clearGap(apiFetchWithSession, practiceId, engagementId, gapId);
	}

	async saveDays(staffId: string, days: { from?: string; to?: string }): Promise<void> {
		const { practiceId, engagementId } = this.reference;
		await saveNarrowing(apiFetchWithSession, practiceId, engagementId, staffId, days);
	}

	async changed(): Promise<void> {
		await this.#screen.facts.changed('onCallChanged');
	}
}
