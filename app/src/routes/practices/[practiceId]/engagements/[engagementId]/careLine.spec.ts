import { describe, expect, it } from 'vitest';
import { careLine } from './careLine.js';

const DUE = '2027-03-01';

describe('careLine', () => {
	it('places today, the day on call opens and the due day on 42 weeks', () => {
		const line = careLine({ dueDay: DUE, onCallFrom: '2027-02-15', today: '2027-02-01' });

		expect(line.along).toBeCloseTo((252 / 294) * 100);
		expect(line.onCall).toBeCloseTo((266 / 294) * 100);
		expect(line.due).toBeCloseTo((280 / 294) * 100);
		expect(line.isOnCall).toBe(false);
	});

	it('says on call has opened on the day it opens and after', () => {
		expect(careLine({ dueDay: DUE, onCallFrom: '2027-02-15', today: '2027-02-15' }).isOnCall).toBe(true);
		expect(careLine({ dueDay: DUE, onCallFrom: '2027-02-15', today: '2027-02-20' }).isOnCall).toBe(true);
	});

	it('leaves the window out when no day on call is known', () => {
		const line = careLine({ dueDay: DUE, today: '2027-02-01' });

		expect(line.onCall).toBeUndefined();
		expect(line.isOnCall).toBe(false);
	});

	it('keeps every mark on the line', () => {
		expect(careLine({ dueDay: DUE, today: '2025-01-01' }).along).toBe(0);
		expect(careLine({ dueDay: DUE, today: '2028-01-01' }).along).toBe(100);
	});
});
