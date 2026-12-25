import { afterEach, beforeEach, vi } from 'vitest';

/**
Holds today at noon UTC on `day` for every test in the file, so a day drawn without this year's reads the same next year.
*/
export function fixToday(day: string): void {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date(`${day}T12:00:00Z`));
	});
	afterEach(() => {
		vi.useRealTimers();
	});
}
