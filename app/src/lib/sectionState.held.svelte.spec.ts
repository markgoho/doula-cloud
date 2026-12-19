import { afterEach, describe, expect, it, vi } from 'vitest';

const page = vi.hoisted(() => ({ url: new URL('http://localhost/practices/p-1/engagements/e-1') }));
vi.mock('./appState.svelte.js', () => ({ page }));

const { SectionState } = await import('./sectionState.svelte.js');
const { RefusalError } = await import('./formErrors.js');
const { forgetHeldReads, heldRead, heldReadState, holdKey, noteWrite } = await import('./heldReads.svelte.js');

afterEach(() => {
	forgetHeldReads();
	page.url = new URL('http://localhost/practices/p-1/engagements/e-1');
	document.body.replaceChildren();
});

const deferred = <Value>() => Promise.withResolvers<Value>();

async function returnWithRefreshOut(name: string) {
	await visit(name, async () => ['v1']);
	const answer = deferred<string[]>();
	const section = new SectionState<string[]>([]);
	await section.load(() => answer.promise, 'Failed', { hold: name });
	return { answer, section };
}

async function visit(name: string, read: () => Promise<string[]>, options: { apply?: (v: string[]) => void; canRedraw?: () => boolean } = {}) {
	const section = new SectionState<string[]>([]);
	const loaded = await section.load(read, 'Failed', { hold: name, ...options });
	return { section, loaded };
}

describe('SectionState.load with a hold', () => {
	it('draws a first visit as it always did, and holds what it read', async () => {
		const { section } = await visit('visits', async () => ['a']);

		expect(section.value).toEqual(['a']);
		expect(heldRead(holdKey('visits', []))?.value).toEqual(['a']);
	});

	it('draws what it held on a return in the first frame, settled and not busy, with the read running behind', async () => {
		await visit('visits', async () => ['old']);
		const answer = deferred<string[]>();

		const section = new SectionState<string[]>([]);
		const loading = section.load(() => answer.promise, 'Failed', { hold: 'visits' });

		expect(section.value).toEqual(['old']);
		expect(section.hasSettled).toBe(true);
		expect(section.isBusy).toBe(false);
		expect(await loading).toBe(true);

		answer.resolve(['new']);
		await vi.waitFor(() => expect(section.value).toEqual(['new']));
		expect(heldReadState.isOutOfDate).toBe(false);
	});

	it('keeps a key per name and per address, so one Engagement is never drawn under another', async () => {
		await visit('visits', async () => ['e-1 visit']);
		page.url = new URL('http://localhost/practices/p-1/engagements/e-2');
		const answer = deferred<string[]>();

		const section = new SectionState<string[]>([]);
		void section.load(() => answer.promise, 'Failed', { hold: 'visits' });

		expect(section.value).toEqual([]);
		expect(section.hasSettled).toBe(false);
		expect(section.isBusy).toBe(true);

		const other = new SectionState<string[]>([]);
		void other.load(() => answer.promise, 'Failed', { hold: 'messages' });
		expect(other.hasSettled).toBe(false);
	});

	it('keeps the data and says the page may be out of date when the refresh fails', async () => {
		await visit('visits', async () => ['old']);
		const section = new SectionState<string[]>([]);

		await section.load(() => Promise.reject(new Error('down')), 'Failed', { hold: 'visits' });

		await vi.waitFor(() => expect(heldReadState.isOutOfDate).toBe(true));
		expect(section.value).toEqual(['old']);
		expect(section.error).toBe('');
	});

	it('keeps the out-of-date line when a later pane refreshes fresh', async () => {
		await visit('visits', async () => ['old']);
		await visit('messages', async () => ['old']);
		const failing = new SectionState<string[]>([]);
		const landing = new SectionState<string[]>([]);

		await failing.load(() => Promise.reject(new Error('down')), 'Failed', { hold: 'visits' });
		await vi.waitFor(() => expect(heldReadState.isOutOfDate).toBe(true));
		await landing.load(async () => ['new'], 'Failed', { hold: 'messages' });
		await vi.waitFor(() => expect(landing.value).toEqual(['new']));

		expect(heldReadState.isOutOfDate).toBe(true);
	});

	it('drops the held read and says why on a refusal', async () => {
		await visit('visits', async () => ['old']);
		const section = new SectionState<string[]>([]);

		await section.load(() => Promise.reject(new RefusalError('Not allowed', undefined, 403)), 'Failed', { hold: 'visits' });

		await vi.waitFor(() => expect(section.error).toBe('Not allowed'));
		expect(heldRead(holdKey('visits', []))).toBeUndefined();
	});

	it('says its own words when a refusal carries none, and nothing when a save has replaced the read', async () => {
		await visit('visits', async () => ['old']);
		const bare = new SectionState<string[]>([]);
		await bare.load(() => Promise.reject(new RefusalError('', undefined, 404)), 'Gone', { hold: 'visits' });
		await vi.waitFor(() => expect(bare.error).toBe('Gone'));

		await visit('visits', async () => ['old']);
		const answer = deferred<string[]>();
		const saved = new SectionState<string[]>([]);
		await saved.load(() => answer.promise, 'Gone', { hold: 'visits' });
		await saved.mutate(async () => ['saved'], 'Failed');
		answer.reject(new RefusalError('Not allowed', undefined, 403));
		await new Promise((done) => { setTimeout(done, 20); });

		expect(saved.error).toBe('');
		expect(saved.value).toEqual(['saved']);
	});

	it('survives an apply that throws, held or fresh', async () => {
		await visit('visits', async () => ['old']);
		const section = new SectionState<string[]>([]);
		const apply = vi.fn(() => Promise.reject(new Error('previews')));

		await section.load(async () => ['new'], 'Failed', { hold: 'visits', apply });

		await vi.waitFor(() => expect(apply).toHaveBeenCalledTimes(2));
		expect(section.value).toEqual(['new']);
	});

	it('hands each answer to apply, the held one first, so what a section keeps outside its value is drawn too', async () => {
		await visit('visits', async () => ['old']);
		const applied: string[][] = [];

		const section = new SectionState<string[]>([]);
		await section.load(async () => ['new'], 'Failed', { hold: 'visits', apply: (v) => void applied.push(v) });

		await vi.waitFor(() => expect(applied).toEqual([['old'], ['new']]));
	});

	// A save the person made in the pane: the pane shows its own saved state.
	it('never draws a refresh that began before a save in the pane', async () => {
		const { answer, section } = await returnWithRefreshOut('contract');

		await section.mutate(async () => ['v2 saved'], 'Failed');
		answer.resolve(['v1 from before the save']);
		await Promise.resolve();
		await new Promise((done) => { setTimeout(done, 20); });

		expect(section.value).toEqual(['v2 saved']);
	});

	it('never draws a refresh that began before a write made elsewhere on the page', async () => {
		const { answer, section } = await returnWithRefreshOut('contract');

		noteWrite('/api/practices/p-1/engagements/e-1/messages');
		answer.resolve(['from before the write']);
		await new Promise((done) => { setTimeout(done, 20); });

		expect(section.value).toEqual(['v1']);
	});

	it('reads fresh, with nothing drawn from before a write, on the visit after one', async () => {
		await visit('contract', async () => ['v1']);
		noteWrite('/api/practices/p-1/engagements/e-1/contract');

		const section = new SectionState<string[]>([]);
		void section.load(() => deferred<string[]>().promise, 'Failed', { hold: 'contract' });

		expect(section.hasSettled).toBe(false);
		expect(section.value).toEqual([]);
	});

	// An unsaved form: a field that takes typing has focus when the refresh lands.
	it('waits for a person to leave a field before it redraws, and then draws', async () => {
		await visit('visits', async () => ['old']);
		const input = document.createElement('input');
		document.body.append(input);
		input.focus();
		const answer = deferred<string[]>();
		const section = new SectionState<string[]>([]);
		await section.load(() => answer.promise, 'Failed', { hold: 'visits' });

		answer.resolve(['new']);
		await new Promise((done) => { setTimeout(done, 20); });
		expect(section.value).toEqual(['old']);

		input.blur();
		await vi.waitFor(() => expect(section.value).toEqual(['new']));
	});

	// A form open on a checkbox or button has no field with typing focus.
	it('leaves the section as it is when the page says a person has gone further into it', async () => {
		await visit('visits', async () => ['old']);
		const section = new SectionState<string[]>([]);

		await section.load(async () => ['new'], 'Failed', { hold: 'visits', canRedraw: () => false });
		await new Promise((done) => { setTimeout(done, 20); });

		expect(section.value).toEqual(['old']);
	});

	it('draws a held read once per address, so a reload from a push never redraws older data', async () => {
		await visit('messages', async () => ['one']);
		const section = new SectionState<string[]>([]);
		await section.load(async () => ['one'], 'Failed', { hold: 'messages' });
		await vi.waitFor(() => expect(section.value).toEqual(['one']));

		const loaded = await section.load(async () => ['one', 'two'], 'Failed', { hold: 'messages' });

		expect(loaded).toBe(true);
		expect(section.value).toEqual(['one', 'two']);
		expect(section.isBusy).toBe(false);
	});

	it('draws what a section keeps as a part of its read through select', async () => {
		const section = new SectionState<number[]>([]);
		await section.load(async () => ({ list: [1], owed: 5 }), 'Failed', { hold: 'invoices', select: (read) => read.list });
		const returning = new SectionState<number[]>([]);

		void returning.load(() => deferred<{ list: number[]; owed: number }>().promise, 'Failed', {
			hold: 'invoices',
			select: (read) => read.list
		});

		expect(returning.value).toEqual([1]);
	});

	it('leaves a load with no name as it was', async () => {
		const section = new SectionState<string[]>([]);

		await section.load(async () => ['a'], 'Failed', { apply: vi.fn() });

		expect(section.value).toEqual(['a']);
		expect(heldRead(holdKey('visits', []))).toBeUndefined();
	});
});
