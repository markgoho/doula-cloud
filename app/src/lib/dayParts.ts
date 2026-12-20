export function dayParts(day: string): [year: number, month: number, date: number] {
	const [year, month, date] = day.split('-', 3);
	return [Number(year), Number(month), Number(date)];
}
