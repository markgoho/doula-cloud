import { flushSync } from 'svelte';
import { describe, expect, it } from 'vitest';
import { LandedRoster } from './landedRoster.svelte.js';
import type { LabeledValue } from './roles.js';

const priya = [{ value: 'staff-1', label: 'Priya Raman' }];
const joss = [{ value: 'staff-2', label: 'Joss Adeyemi' }];

function setup(first: Promise<LabeledValue[]> | undefined) {
	let read = $state.raw(first);
	let roster!: LandedRoster;
	const stop = $effect.root(() => {
		roster = new LandedRoster(() => read);
	});
	flushSync();
	return {
		roster,
		stop,
		readAgain: (next: Promise<LabeledValue[]>) => {
			read = next;
			flushSync();
		}
	};
}

describe('LandedRoster', () => {
	it('is empty until the roster lands', async () => {
		const { roster, stop } = setup(Promise.resolve(priya));
		expect(roster.isLanded).toBe(false);

		await Promise.resolve();

		expect(roster.isLanded).toBe(true);
		expect(roster.doulas).toEqual(priya);
		stop();
	});

	it('has nothing to wait for where no roster is read', () => {
		const { roster, stop } = setup(undefined);

		expect(roster.isLanded).toBe(true);
		expect(roster.doulas).toEqual([]);
		stop();
	});

	it('keeps the later of two reads, whichever lands last', async () => {
		const slow = Promise.withResolvers<LabeledValue[]>();
		const { roster, stop, readAgain } = setup(slow.promise);
		readAgain(Promise.resolve(joss));
		await Promise.resolve();
		slow.resolve(priya);
		await slow.promise;

		expect(roster.doulas).toEqual(joss);
		stop();
	});
});
