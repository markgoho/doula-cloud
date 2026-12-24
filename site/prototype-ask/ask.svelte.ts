// PROTOTYPE (#4427): the page's state, in memory.
import { FIXED, SAMPLE, replyTo, type Reply } from './fixtures.js';

export const LIMIT = 500;

export interface Exchange {
	id: number;
	question: string;
	reply: Reply;
	// Words of the reply on screen so far; all of them once `isDone`.
	shown: number;
	isDone: boolean;
}

export type View = 'ask' | 'home' | 'pricing' | 'compare';
export type Entry = 'link' | 'questions' | 'box';

class Ask {
	view = $state<View>('ask');
	entry = $state<Entry>('questions');
	exchanges = $state<Exchange[]>([]);
	draft = $state('');
	error = $state<string>();
	#next = 0;
	#timer: ReturnType<typeof setInterval> | undefined;

	latest = $derived(this.exchanges.at(-1));
	isWriting = $derived(this.latest !== undefined && !this.latest.isDone);
	isClosed = $derived(this.latest?.reply.kind === 'spent' || this.latest?.reply.kind === 'limit');

	reset() {
		clearInterval(this.#timer);
		this.exchanges = [];
		this.draft = '';
		this.error = undefined;
	}

	submit() {
		const question = this.draft.trim();
		if (question === '') this.error = 'Enter your question';
		else if ([...question].length > LIMIT) this.error = `Your question must be ${LIMIT} characters or fewer`;
		else this.ask(question);
	}

	ask(question: string, reply = replyTo(question), isInstant = false) {
		if (this.isWriting) return;
		this.error = undefined;
		this.draft = '';
		if (this.view !== 'ask') {
			this.exchanges = [];
			scrollTo(0, 0);
		}
		this.view = 'ask';
		this.exchanges.push({ id: this.#next++, question, reply, shown: 0, isDone: false });
		const exchange = this.exchanges.at(-1)!;
		const total = reply.text.join(' ').split(' ').length;
		if (isInstant || reply.kind !== 'answer') {
			exchange.shown = total;
			exchange.isDone = true;
			return;
		}
		// A second of waiting, then a few words at a time.
		let tick = 0;
		this.#timer = setInterval(() => {
			tick += 1;
			if (tick < 10) return;
			exchange.shown += 2;
			if (exchange.shown >= total) {
				exchange.isDone = true;
				clearInterval(this.#timer);
			}
		}, 90);
	}

	// Puts the page in one state, for the bar.
	show(state: string) {
		this.reset();
		this.view = 'ask';
		if (state === 'start') return;
		if (state === 'empty') this.submit();
		else if (state === 'long') {
			this.draft = 'I have a practice with four doulas and we share on-call. '.repeat(10).trim();
			this.submit();
		} else if (state === 'writing') {
			this.ask(SAMPLE.answer, undefined, true);
			const exchange = this.latest!;
			exchange.isDone = false;
			exchange.shown = 14;
		} else if (state === 'several') {
			this.ask('What does it cost?', undefined, true);
			this.ask(SAMPLE.unknown, undefined, true);
			this.ask(SAMPLE.answer, undefined, true);
		} else if (state === 'answer') this.ask(SAMPLE.answer, undefined, true);
		else this.ask(SAMPLE[state as Reply['kind']], FIXED[state as keyof typeof FIXED], true);
	}
}

export const ask = new Ask();
