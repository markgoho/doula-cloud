import { page } from '#lib/appState.svelte.js';
import { canActOnRoster, isOwner as checkIsOwner } from '#lib/roles.js';
import type { PracticeSession } from '../../+layout.js';

/**
 * What the Staff member's page and its question pages each read off the
 * address and the session: the Practice, the Staff member, and what the
 * signed-in person may do here. Call it while a component initializes.
 */
export function staffRoute() {
	const practiceId = $derived(page.params.practiceId!);
	const staffId = $derived(page.params.staffId!);
	const session = $derived((page.data as { session: PracticeSession }).session);
	const isOwnRecord = $derived(session.staffId === page.params.staffId);
	return {
		get isOwnRecord() {
			return isOwnRecord;
		},
		get practiceId() {
			return practiceId;
		},
		get staffId() {
			return staffId;
		},
		get session() {
			return session;
		},
		/**
		 * Whether this Membership is the signed-in person's to change. An
		 * Admin's answer waits for `member`, since it turns on the roles held.
		 */
		canChange(member: { roles: readonly string[] } | undefined): boolean {
			return member ? canActOnRoster(session, member.roles) : checkIsOwner(session);
		}
	};
}
