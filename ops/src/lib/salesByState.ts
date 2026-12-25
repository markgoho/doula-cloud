import { answer, type Outcome } from './act.ts';
import type { SalesByStateRead } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';

export type SalesByState = SalesByStateRead;

export async function readSalesByState(fetcher: typeof fetch): Promise<Outcome<SalesByState>> {
	const route = 'GET /api/credits/by-state';
	return answer(route, await fetcher(...routeRequest(route)));
}
