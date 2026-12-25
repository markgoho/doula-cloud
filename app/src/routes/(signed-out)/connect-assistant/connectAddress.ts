import { resolve } from '$app/paths';

/**
A Practice's own page that asks, with what the assistant sent.
*/
export function connectAddress(practiceId: string, search: string): string {
	return `${resolve('/practices/[practiceId]/settings/assistants/connect', { practiceId })}${search}`;
}
