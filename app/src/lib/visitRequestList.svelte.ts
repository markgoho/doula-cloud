import { apiFetchWithSession } from './api.js';
import { loadVisitRequests, type RequestFilter, type StaffVisitRequest } from './staffVisitRequest.js';

/**
The waiting Visit requests a screen draws (#3687). Read live each time and
never held (ADR-0078): the answer to a request is somebody else's write, so a
kept copy would bring it back. A read that fails leaves the last list drawn and
says so; the one that lands last wins.
*/
export class VisitRequestList {
	private count = 0;
	private readonly practiceId: () => string;
	private readonly filter: () => RequestFilter;
	items = $state<StaffVisitRequest[]>([]);
	hasFailed = $state(false);
	isRead = $state(false);

	constructor(practiceId: () => string, filter: () => RequestFilter) {
		this.practiceId = practiceId;
		this.filter = filter;
	}

	async read(): Promise<void> {
		const mine = ++this.count;
		try {
			const landed = await loadVisitRequests(apiFetchWithSession, this.practiceId(), this.filter());
			if (mine !== this.count) return;
			this.items = landed;
			this.hasFailed = false;
		} catch {
			if (mine === this.count) this.hasFailed = true;
		} finally {
			if (mine === this.count) this.isRead = true;
		}
	}
}
