import type { Properties } from '../routes/practices/[practiceId]/engagements/[engagementId]/OnCallPane.types.js';
import type { OnCallScreen } from '../routes/practices/[practiceId]/engagements/[engagementId]/onCallSection.svelte.js';
import { session } from '../routes/practices/[practiceId]/engagements/[engagementId]/page.fixture.js';

export function onCallScreen(screen: Partial<OnCallScreen> & Pick<OnCallScreen, 'facts'>): OnCallScreen {
	return {
		session: () => session,
		reference: () => ({ practiceId: 'practice-1', engagementId: 'engagement-1' }),
		isAttachQuestion: () => false,
		canGiveDueDate: () => false,
		giveDueDate: () => {},
		putDoulaOn: () => {},
		say: () => {},
		...screen
	};
}

export function paneSection(
	section: Partial<Properties['section']> & Pick<Properties['section'], 'panel' | 'today' | 'now' | 'dueDate'>
): Properties['section'] {
	return {
		session,
		reference: { practiceId: 'practice-1', engagementId: 'engagement-1' },
		clientName: 'Millie Boyd',
		clientId: 'client-1',
		description: '',
		isSolo: false,
		isUnread: false,
		isAttachQuestion: false,
		putDoulaOnWords: '',
		isDoulaWanted: false,
		canGiveDueDate: false,
		load: async () => {},
		recordGap: async () => {},
		removeGap: async () => {},
		saveDays: async () => {},
		changed: async () => {},
		coverDone: async () => {},
		giveDueDate: () => {},
		putDoulaOn: () => {},
		...section
	};
}
