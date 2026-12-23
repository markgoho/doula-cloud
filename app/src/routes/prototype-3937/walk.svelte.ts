// PROTOTYPE (#3937): the sample Practice, its Clients and every sum the screens show.
import { formatMoney } from '#lib/money.js';

export type SoldBy = 'price' | 'hour';
export type HourKind = 'day' | 'night';

export interface CareVisit {
	id: string;
	when: string;
	doula: string;
	kind: HourKind;
	minutes?: number;
	planned?: string;
}

export const cents = (dollars: string) => Math.round((Number(dollars.replaceAll(',', '')) || 0) * 100);
export const money = (amount: number) => formatMoney(amount, 'usd');
export const amountOf = (minutes: number) => String(Math.round((minutes / 60) * 100) / 100);
export const hourWord = (count: string) => `${count} ${count === '1' ? 'hour' : 'hours'}`;

export interface Rates {
	birth: string;
	included: string;
	soldBy: SoldBy[];
	price: string;
	hourly: string;
	night: string;
}

export const camilleVisits: readonly CareVisit[] = [
	{ id: 'c6', when: 'Mon, Dec 21, 10:00am', doula: 'Priya Raman', kind: 'day', planned: 'Planned for 3 hours' },
	{ id: 'c5', when: 'Sat, Dec 19, 10:00am', doula: 'Imani Brooks', kind: 'day', minutes: 210 },
	{ id: 'c4', when: 'Thu, Dec 17, 10:00pm', doula: 'Lena Vasquez', kind: 'night', minutes: 480 },
	{ id: 'c3', when: 'Mon, Dec 14, 1:00pm', doula: 'Priya Raman', kind: 'day', minutes: 240 },
	{ id: 'c2', when: 'Thu, Dec 10, 10:00pm', doula: 'Lena Vasquez', kind: 'night', minutes: 480 },
	{ id: 'c1', when: 'Tue, Dec 8, 10:00am', doula: 'Priya Raman', kind: 'day', minutes: 180 }
];

export const laterVisits: readonly CareVisit[] = [
	{ id: 'c10', when: 'Tue, Jan 12, 10:00am', doula: 'Priya Raman', kind: 'day', minutes: 240 },
	{ id: 'c9', when: 'Tue, Jan 5, 1:00pm', doula: 'Imani Brooks', kind: 'day', minutes: 240 },
	{ id: 'c8', when: 'Wed, Dec 30, 10:00am', doula: 'Priya Raman', kind: 'day', minutes: 240 },
	{ id: 'c7', when: 'Mon, Dec 28, 10:00pm', doula: 'Lena Vasquez', kind: 'night', minutes: 480 }
];

export const hannahVisits: readonly CareVisit[] = [
	{ id: 'h3', when: 'Wed, Dec 16, 1:00pm', doula: 'Lena Vasquez', kind: 'day', minutes: 180 },
	{ id: 'h2', when: 'Wed, Dec 9, 10:00am', doula: 'Priya Raman', kind: 'day', minutes: 150 },
	{ id: 'h1', when: 'Fri, Dec 4, 10:00am', doula: 'Priya Raman', kind: 'day', minutes: 180 }
];

export class Walk {
	rates = $state<Rates>({ birth: '2500.00', included: '12', soldBy: ['price', 'hour'], price: '1800.00', hourly: '45.00', night: '55.00' });
	chosen = $state<SoldBy>();
	price = $state('');
	dayHours = $state('20');
	nightHours = $state('24');
	addDay = $state('10');
	addNight = $state('');
	recorded = $state<number>();

	offersBoth = $derived(this.rates.soldBy.length > 1);
	soldBy = $derived<SoldBy | undefined>(this.offersBoth ? this.chosen : (this.rates.soldBy[0] ?? 'price'));
	hasNight = $derived(cents(this.rates.night) > 0);
	flatPrice = $derived(this.price || this.rates.price);
	hourPriceCents = $derived(this.costOf(this.dayHours, this.nightHours));
	addedWords = $derived(this.words(this.addDay, this.addNight));
	addedCents = $derived(this.costOf(this.addDay, this.addNight));

	costOf(day: string, night: string): number {
		const nights = this.hasNight ? (Number(night) || 0) * cents(this.rates.night) : 0;
		return Math.round((Number(day) || 0) * cents(this.rates.hourly) + nights);
	}

	words(day: string, night: string): string {
		if (!this.hasNight) return hourWord(day || '0');
		return [Number(day) > 0 ? `${day} day` : '', Number(night) > 0 ? `${night} night` : ''].filter(Boolean).join(' and ') + ' hours';
	}
}
