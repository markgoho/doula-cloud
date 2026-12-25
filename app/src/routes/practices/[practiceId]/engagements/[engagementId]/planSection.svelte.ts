import { SvelteSet } from 'svelte/reactivity';
import type { ActStatus } from '#lib/actStatus.svelte.js';
import { apiFetchWithSession } from '#lib/api.js';
import { RefusalError } from '#lib/formErrors.js';
import {
	AnswerConflictError,
	answerWords,
	changedAnswers,
	createInstance,
	loadInstance,
	planProgress,
	saveAnswers,
	setAnswer,
	toggleMultiSelectOption,
	type Answers,
	type Field,
	type Instance
} from '#lib/planInstance.js';
import { SectionState } from '#lib/sectionState.svelte.js';
import type { EngagementFacts } from './engagementFacts.svelte.js';
import { planLine, type LineState, type ReadStatus } from './sectionLines.js';

const HEADINGS = { care_plan: 'Care Plan', birth_plan: 'Birth Plan' } as const;

export type PlanType = keyof typeof HEADINGS;

export interface PlanScreen {
	facts: Pick<EngagementFacts, 'current' | 'changed'>;
	reference: () => { practiceId: string; engagementId: string };
	/**
	The status a saved plan leaves. The screen's, because a module has no component to register one from.
	*/
	acted: Pick<ActStatus, 'say' | 'clear'>;
}

export interface AnswerConflict {
	field: Field;
	saved: string;
}

export class PlanSection {
	readonly #type: PlanType;
	readonly #screen: PlanScreen;
	readonly #plan = new SectionState<Instance | undefined>(undefined);
	#isRead = $state(false);
	#isAskedFor = $state(false);
	#isFormOpen = $state(false);
	#draft = $state<Answers>({});
	#opened: Answers = {};
	#conflicts = $state<AnswerConflict[]>([]);
	#isOpenerRefocused = $state(false);

	readonly #line = $derived.by((): LineState => {
		const instance = this.#plan.value;
		const { kind, offersBirthPlanToStart } = this.#screen.facts.current;
		let read: ReadStatus = 'loading';
		if (this.isRead) read = this.isUnread ? 'failed' : 'ready';
		const isNotNeeded = this.#type === 'birth_plan' && !instance && !offersBirthPlanToStart;
		return planLine(this.heading, {
			read,
			progress: instance ? planProgress(instance.fields, instance.answers) : undefined,
			notNeeded: isNotNeeded ? (kind === 'birth' ? 'outcome' : 'postpartum') : undefined
		});
	});

	// A new Birth Plan has nothing to read yet, so starting one opens its
	// questions at once. A new Care Plan lands on its briefing.
	start = async (): Promise<void> => {
		const { practiceId, engagementId } = this.#screen.reference();
		const isStarted = await this.#plan.mutate(
			() => createInstance(apiFetchWithSession, practiceId, engagementId, this.#type),
			"We couldn't start the plan. Try again."
		);
		if (!isStarted) return;
		if (this.#type === 'birth_plan') this.openForm();
		await this.#screen.facts.changed('planChanged');
	};

	// #3032: one answer saved on its own, as one change to what it held when
	// it was opened (#4214). A refusal that is not a conflict is handed back.
	saveAnswer = async (): Promise<boolean | RefusalError> => {
		let refusal: RefusalError | undefined;
		const isSaved = await this.#write("We couldn't save the answer. Try again.", (error) => {
			refusal = error;
		});
		if (refusal) {
			this.#plan.error = '';
			return refusal;
		}
		if (isSaved) await this.#screen.facts.changed('planChanged');
		return isSaved;
	};

	// Holds what the answers were, so a read that lands while one is being
	// typed does not move what the save is checked against.
	openAnswer = (): void => {
		this.closeAnswer();
		this.#opened = { ...this.#plan.value?.answers };
		this.#draft = { ...this.#opened };
	};

	// A refused save left the last-change line stale, so the plan is read again.
	closeAnswer = (): void => {
		this.#plan.error = '';
		if (this.#conflicts.length === 0) return;
		this.#conflicts = [];
		void this.load();
	};

	openForm = (): void => {
		this.#isOpenerRefocused = false;
		this.openAnswer();
		this.#screen.acted.clear();
		this.#isFormOpen = true;
	};

	cancelForm = (): void => {
		this.#isFormOpen = false;
		this.#isOpenerRefocused = true;
		this.closeAnswer();
	};

	changeAnswer = (fieldId: string, value: unknown): void => {
		this.#draft = setAnswer(this.#draft, fieldId, value);
	};

	toggleOption = (fieldId: string, option: string): void => {
		this.#draft = toggleMultiSelectOption(this.#draft, fieldId, option);
	};

	useSaved = (fieldId: string): void => {
		this.#draft = setAnswer(this.#draft, fieldId, this.#opened[fieldId]);
	};

	save = async (event: SubmitEvent): Promise<void> => {
		event.preventDefault();
		if (!(await this.#write("We couldn't save the plan. Try again."))) return;
		this.#isFormOpen = false;
		this.#screen.acted.say(`${this.heading} saved.`);
		await this.#screen.facts.changed('planChanged');
	};

	constructor(type: PlanType, screen: PlanScreen) {
		this.#type = type;
		this.#screen = screen;
	}

	// The saved plan is the BFF's answer, so a Staff edit's cleared
	// Birth Plan acknowledgment reads back at once.
	async #write(failureMessage: string, onRefusal?: (refusal: RefusalError) => void): Promise<boolean> {
		const { practiceId, engagementId } = this.#screen.reference();
		const changes = changedAnswers(this.#opened, this.#draft);
		let conflict: AnswerConflictError | undefined;
		const isSaved = await this.#plan.mutate(async () => {
			try {
				return await saveAnswers(apiFetchWithSession, practiceId, engagementId, this.#type, changes);
			} catch (error) {
				if (error instanceof AnswerConflictError) conflict = error;
				else if (error instanceof RefusalError) onRefusal?.(error);
				throw error;
			}
		}, failureMessage);
		if (conflict) {
			this.#plan.error = '';
			this.#rebase(conflict);
		}
		if (isSaved) this.#conflicts = [];
		return isSaved;
	}

	#rebase({ conflicts, answers }: AnswerConflictError): void {
		const instance = this.#plan.value;
		if (!instance) return;
		const typed = new SvelteSet(changedAnswers(this.#opened, this.#draft).map((change) => change.fieldId));
		let draft = this.#draft;
		let opened = this.#opened;
		for (const { id } of instance.fields) {
			const isRefused = conflicts.includes(id);
			if (!isRefused && typed.has(id)) continue;
			opened = setAnswer(opened, id, answers[id]);
			if (!typed.has(id)) draft = setAnswer(draft, id, answers[id]);
		}
		this.#opened = opened;
		this.#draft = draft;
		this.#plan.value = { ...instance, answers };
		this.#conflicts = instance.fields
			.filter((field) => conflicts.includes(field.id))
			.map((field) => ({ field, saved: answerWords(field, answers) ?? 'Not answered yet' }));
	}

	// The Engagement read says whether each plan exists (#2591), so one not
	// started is never asked for, which would log a 404.
	async load(): Promise<void> {
		const { hasCarePlan, hasBirthPlan } = this.#screen.facts.current;
		if (this.#type === 'care_plan' ? hasCarePlan : hasBirthPlan) {
			this.#isAskedFor = true;
			this.#isRead = false;
			const { practiceId, engagementId } = this.#screen.reference();
			await this.#plan.load(
				() => loadInstance(apiFetchWithSession, practiceId, engagementId, this.#type),
				"We couldn't load the plan.",
				{ hold: `plan ${this.#type}`, canRedraw: () => !this.#isFormOpen }
			);
		}
		this.#isRead = true;
	}

	get heading(): 'Care Plan' | 'Birth Plan' {
		return HEADINGS[this.#type];
	}

	/**
	Whether the plan has been asked for and answered, or the Engagement has none to ask for.
	*/
	get isRead(): boolean {
		return this.#isRead || this.#plan.hasSettled;
	}

	// A plan that exists and could not be read says so, through a retry too, never "not started".
	get isUnread(): boolean {
		const { value, error, isBusy, hasSettled } = this.#plan;
		return this.#isAskedFor && !value && (error !== '' || (isBusy && hasSettled));
	}

	get instance(): Instance | undefined {
		return this.#plan.value;
	}

	get line(): LineState {
		return this.#line;
	}

	get error(): string {
		return this.#plan.error;
	}

	get isBusy(): boolean {
		return this.#plan.isBusy;
	}

	get isFormOpen(): boolean {
		return this.#isFormOpen;
	}

	get isOpenerRefocused(): boolean {
		return this.#isOpenerRefocused;
	}

	get draft(): Answers {
		return this.#draft;
	}

	get conflicts(): AnswerConflict[] {
		return this.#conflicts;
	}
}
