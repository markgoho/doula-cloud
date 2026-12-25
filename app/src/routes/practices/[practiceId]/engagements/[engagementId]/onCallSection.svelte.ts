import { SvelteDate } from 'svelte/reactivity';
import { apiFetchWithSession } from '#lib/api.js';
import { formatCalendarDayNear, weeksAlong } from '#lib/dates.js';
import { clearGap, loadEngagementOnCall, nobodyWhen, saveGap, type EngagementOnCall, type GapDraft } from '#lib/onCall.js';
import { hasDoulaChoice } from '#lib/roles.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import { onCallClockOf, onCallDayOf } from '#lib/onCallClock.js';
import type { PageData } from './$types';
import type { EngagementFacts } from './engagementFacts.svelte.js';
import { gapCover } from '#lib/onCallGap.js';
import { onCallLine, type LineState } from './sectionLines.js';
import type { WaitingHeading } from './sectionOrder.js';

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

export class OnCallSection {
	readonly #screen: OnCallScreen;
	readonly #read = new SectionState<EngagementOnCall | undefined>(undefined);
	#wasUnread = $state(false);
	readonly #today = $derived.by(() => onCallDayOf(new SvelteDate(Date.now()), onCallClockOf(this.session)));
	readonly #now = $derived.by(() => {
		void this.panel;
		return new SvelteDate(Date.now());
	});

	readonly #isEnded = $derived.by(() => {
		const { status, birthOutcome, kind } = this.#screen.facts.current;
		// "Not known" records no date, so on call runs on until care ends.
		const hasPregnancyEnded = birthOutcome !== undefined && birthOutcome !== 'unknown';
		return status === 'completed' || hasPregnancyEnded || kind === 'postpartum';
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
		this.panel ? gapCover(this.panel, onCallClockOf(this.session), this.#now) : undefined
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
		this.#wasUnread = this.isUnread;
		const { practiceId, engagementId } = this.reference;
		await this.#read.load(
			() => loadEngagementOnCall(apiFetchWithSession, practiceId, engagementId),
			"We couldn't load who is on call.",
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
		const { dueDate, birthOutcome } = this.#screen.facts.current;
		return birthOutcome === undefined ? dueDate : undefined;
	}

	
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
		return pregnancyEndedOn ? `On call ended on ${formatCalendarDayNear(pregnancyEndedOn, this.session.timezone)}.` : 'On call has ended.';
	}

	get line(): LineState {
		return this.#line;
	}

	
	get leadsWithGap(): boolean {
		const line = this.#line;
		const isGap = !('pending' in line) && line.tone === 'warning';
		return isGap && !this.#isEnded && (this.panel === undefined || this.#cover !== undefined);
	}

	get gapHeading(): WaitingHeading {
		return this.#screen.facts.current.doulas.length === 0 ? 'No Doula' : 'Nobody on call';
	}

	get gapWhen(): string | undefined {
		return this.#cover?.when;
	}

	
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

	async recordGap(draft: GapDraft, gapId?: string): Promise<void> {
		const { practiceId, engagementId } = this.reference;
		await saveGap(apiFetchWithSession, practiceId, engagementId, draft, gapId);
	}

	async removeGap(gapId: string): Promise<void> {
		const { practiceId, engagementId } = this.reference;
		await clearGap(apiFetchWithSession, practiceId, engagementId, gapId);
	}

	async changed(): Promise<void> {
		await this.#screen.facts.changed('onCallChanged');
	}
}
