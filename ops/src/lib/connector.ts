import { answer, postAct, stepUpAnswer, type Outcome, type StepUpOutcome } from './act.ts';
import type { ConnectorKey, ConnectorKeyMade, ConnectorKeyView } from './bff.generated.ts';
import { routeRequest } from './bffRoute.ts';
import { newYorkDay } from './dates.ts';
import { sentAt } from './feedback.ts';

export type { ConnectorKey, ConnectorKeyMade, ConnectorKeyView } from './bff.generated.ts';

/**
Where Claude reaches the connector: on ops itself, so it follows the environment.
*/
export function connectorAddress(origin: string): string {
	return `${origin}/api/connector`;
}

export function keyFacts(key: ConnectorKey): { label: string; value: string }[] {
	return [
		{ label: 'Key', value: key.expired ? 'Expired' : 'On' },
		{ label: 'Made', value: newYorkDay(key.madeAt) },
		{ label: key.expired ? 'Stopped working' : 'Stops working', value: newYorkDay(key.expiresAt) },
		{ label: 'Last used', value: key.lastUsedAt ? sentAt(key.lastUsedAt) : 'Not used yet' }
	];
}

export async function readConnectorKey(fetcher: typeof fetch = fetch): Promise<Outcome<ConnectorKeyView>> {
	const route = 'GET /api/connector-key';
	return answer(route, await fetcher(...routeRequest(route)));
}

export async function sendConnectorKey(key: string, fetcher: typeof fetch = fetch): Promise<StepUpOutcome<ConnectorKeyMade>> {
	const route = 'POST /api/connector-keys';
	return stepUpAnswer(route, await postAct(routeRequest(route), key, {}, fetcher));
}

export async function sendConnectorKeyOff(key: string, fetcher: typeof fetch = fetch): Promise<Outcome<ConnectorKeyView>> {
	const route = 'POST /api/connector-key/turn-off';
	return answer(route, await postAct(routeRequest(route), key, {}, fetcher));
}
