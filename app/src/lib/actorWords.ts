export const READER_AS_ACTOR = 'You';

/**
Who a screen names for an act: "You" when the signed-in Staff member did it, otherwise the name the BFF wrote. A reader whose id is not known yet, or an act with no Staff id, keeps the name.
*/
export function actorWords(actorName: string, actorStaffId: string | undefined, viewerId: string | undefined): string {
	return actorStaffId && actorStaffId === viewerId ? READER_AS_ACTOR : actorName;
}
