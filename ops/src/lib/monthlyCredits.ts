import { answer, type Outcome } from './act.ts';
import type { MonthlyCreditsRead } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

type Month = string;

export type { PracticeMonth } from './bff.generated.ts';

export type MonthlyCredits = MonthlyCreditsRead;

export function monthName(month: Month): string {
	const [year, number] = month.split('-', 2);
	return new Date(Date.UTC(Number(year), Number(number) - 1, 1)).toLocaleDateString('en-US', {
		timeZone: 'UTC',
		month: 'long',
		year: 'numeric'
	});
}

export async function readMonthlyCredits(
	month: Month | undefined,
	fetcher: typeof fetch = fetch
): Promise<Outcome<MonthlyCredits>> {
	const route = 'GET /api/credits/monthly';
	const [path, init] = routeRequest(route);
	const query = month ? `?month=${encodeURIComponent(month)}` : '';
	return answer(route, await fetcher(path + query, init));
}
