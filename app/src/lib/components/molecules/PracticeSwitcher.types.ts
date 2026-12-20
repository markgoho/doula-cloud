/*
 * One Practice a person can be looking at, already resolved to a route
 * by the shell. The switcher itself knows nothing about routing -- it is
 * handed hrefs the same way SignOutButton is handed a `signOut`.
 */
export interface PracticeOption {
	practiceId: string;
	practiceName: string;
	roles: string[];
	employmentType: string;
	href: string;
}

/*
 * The Practice a person is looking at, or nothing at all -- a route
 * scoped to the person rather than to a Practice (/account, #484) hands
 * this an empty list and an empty id, and so does any Practice-scoped
 * route in the moment before the Memberships arrive.
 *
 * Exported because it is the switcher's own render condition, and a
 * caller that frames the switcher -- the Staff bar's sheet puts a
 * heading and a divider above it (#673) -- has to know whether there
 * will be anything inside the frame. Restating the predicate at the
 * caller is the same fact written twice, and the copy is what goes
 * stale.
 */
export function currentPracticeOf(
	practices: PracticeOption[],
	currentPracticeId: string
): PracticeOption | undefined {
	return practices.find((practice) => practice.practiceId === currentPracticeId);
}
