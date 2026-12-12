const ORIGIN = 'search';

function key(practiceId: string): string {
	return `doula-cloud:client-origin:${practiceId}`;
}

export function rememberOpenedFromSearch(practiceId: string, clientId: string): void {
	try {
		sessionStorage.setItem(key(practiceId), JSON.stringify({ origin: ORIGIN, clientId }));
	} catch {
		return;
	}
}

export function wasOpenedFromSearch(practiceId: string, clientId: string): boolean {
	try {
		const raw = sessionStorage.getItem(key(practiceId));
		if (raw === null) return false;
		const stored = JSON.parse(raw) as { origin?: unknown; clientId?: unknown };
		return stored.origin === ORIGIN && stored.clientId === clientId;
	} catch {
		return false;
	}
}

export function forgetOpenedFromSearch(practiceId: string): void {
	try {
		sessionStorage.removeItem(key(practiceId));
	} catch {
		return;
	}
}
