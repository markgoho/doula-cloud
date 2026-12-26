import type { SessionInfo } from '#lib/landing.js';

/**
What each form that changes one of Your account's facts is given. `onSaved` takes the facts as they now are, and
what the row says of the save where that isn't "Saved".
*/
export interface ChangeForm {
	session: SessionInfo;
	onSaved: (change: Partial<SessionInfo>, words?: string) => void;
	onCancel: () => void;
}
