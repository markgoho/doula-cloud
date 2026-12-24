import type { LabeledValue } from './roles.js';

export type RosterRead = { doulas: LabeledValue[]; isRosterUnavailable: boolean };

/**
The Schedule's one read of who its Doula filter offers (`schedule/+page.ts`).
*/
export const doulaRoster: { latest?: { practiceId: string; readAt: number; read: Promise<RosterRead> } } = {};

export function forgetRoster(): void {
	doulaRoster.latest = undefined;
}
