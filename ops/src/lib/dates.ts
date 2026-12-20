const LONG = { month: 'long', day: 'numeric', year: 'numeric' } as const;

export function longDate(isoDate: string): string {
	const [year, month, day] = isoDate.split('-', 3);
	return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))).toLocaleDateString('en-US', { ...LONG, timeZone: 'UTC' });
}

export function newYorkDay(instant: string): string {
	return new Date(instant).toLocaleDateString('en-US', { ...LONG, timeZone: 'America/New_York' });
}
