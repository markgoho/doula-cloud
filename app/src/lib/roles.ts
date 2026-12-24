/**
 * ADR-0008's role predicates, read off the Reader `practices/[practiceId]/
 * +layout.ts` resolves once per navigation -- the app-side mirror of
 * `staffauth.Reader.IsOwnerOrAdmin`/`IsAmbientContractor` (api/internal/
 * staffauth/reader.go). This module is drawing only, never a gate: the BFF
 * endpoint is what actually refuses a write (ADR-0006/ADR-0008), and every
 * caller here is deciding what to show, not what to allow.
 */

export interface RoleSession {
	roles: string[];
	isContractor: boolean;
}

/** The two stored `employment_type` values, named once here rather than
 * spelled out as a union by every screen that edits a Membership. */
export type EmploymentType = 'employee' | 'contractor';

/** A stored enum value paired with the word shown for it -- the shape
 * `RadioGroup` and the Roles checkboxes both take their options in. */
export interface LabeledValue<Value extends string = string> {
	value: Value;
	label: string;
}

/**
 * The three stored role values paired with the words the product shows for
 * them -- the one place they are named, so a screen never spells out
 * `owner`, `admin` or `doula` itself (#290). `MembershipFields` renders
 * these as its Roles checkboxes; the signup screen reads the same array to
 * name the roles it grants (#290); the Staff roster and the pending
 * Invitation list read it through `rolesLabel` (#262).
 */
export const ROLE_LABELS: readonly LabeledValue[] = [
	{ value: 'owner', label: 'Owner' },
	{ value: 'admin', label: 'Admin' },
	{ value: 'doula', label: 'Doula' }
];

/** The two stored `employment_type` values and the words shown for them --
 * what a person *is to the business*, as against what she does, which is
 * her roles. `MembershipFields` renders these as its Employment type
 * radios; the roster and Invitation list read them through
 * `employmentTypeLabel` (#262). */
export const EMPLOYMENT_TYPE_LABELS: readonly LabeledValue<EmploymentType>[] = [
	{ value: 'employee', label: 'Employee' },
	{ value: 'contractor', label: 'Contractor' }
];

/** One line under each role and each employment type on the invite and
 * Membership edit forms (#2014): the words alone do not say what an Owner
 * is choosing, and "Admin" in particular is narrower than it sounds. Each
 * is GLOSSARY.md's meaning, said aloud. Here rather than in
 * `MembershipFields` because this file is the one place these values are
 * put into words (`roles.usage.spec.ts`). */
export const ROLE_DESCRIPTIONS: Readonly<Record<string, string>> = {
	owner: 'Runs the Practice: its Staff, its Plan Templates and its billing',
	admin: 'Looks after Clients, Contracts, Invoices, scheduling and Staff',
	doula: 'Works with Clients and Visits'
};

export const EMPLOYMENT_TYPE_DESCRIPTIONS: Readonly<Record<EmploymentType, string>> = {
	employee: 'Inside the business, and sees every Client at this Practice',
	contractor: 'Outside the business, and sees only the work offered and accepted, unless also an Owner or Admin'
};

/**
 * The display word for one stored `practice_role` value.
 *
 * **Unknown values are capitalized and printed, never thrown on.** A role
 * the BFF grows before this map catches up still appears in a person's own
 * list of what she is, rather than vanishing from her row or taking the
 * screen down with it. That is the opposite of `clientRegister.ts`, whose
 * lookups throw on an unrecognized value, and the difference is
 * deliberate: ADR-0005 says a Client must never meet a domain word, so
 * quietly printing a raw enum there would be the exact defect that module
 * exists to prevent. Staff already speak these words -- an Owner reading
 * `Midwife` for a role this build has not labeled is informed, not
 * confused.
 */
export function roleLabel(role: string): string {
	return labelFor(ROLE_LABELS, role);
}

/** A whole `roles` array as one readable string -- `Owner, Admin, Doula`
 * -- in the order the Membership carries them. Lenient on an unknown
 * value, for the reason `roleLabel` gives. */
export function rolesLabel(roles: readonly string[]): string {
	return roles.map((role) => roleLabel(role)).join(', ');
}

/** The display word for one stored `employment_type` value. Lenient on an
 * unknown value, for the reason `roleLabel` gives. */
export function employmentTypeLabel(employmentType: string): string {
	return labelFor(EMPLOYMENT_TYPE_LABELS, employmentType);
}

/**
 * What a person is at a Practice, for the line under a name or an invited
 * address on the Staff roster: the roles as a phrase, and `contractor` only
 * where it is true.
 */
export function membershipSummary(roles: readonly string[], employmentType: string): string {
	const what = rolesInWords(roles) || 'No roles yet';
	return employmentType === 'contractor' ? `${what}, contractor` : what;
}

/**
 * A whole `roles` array as a phrase, `Owner, Admin and Doula`.
 */
export function rolesInWords(roles: readonly string[]): string {
	const labels = roles.map((role) => roleLabel(role));
	const last = labels.pop() ?? '';
	return labels.length > 0 ? `${labels.join(', ')} and ${last}` : last;
}

/**
 * What a person is at one Practice, for the line under its name in the
 * Practice switcher and picker (#2266): `Doula, as a contractor`. The
 * type is set apart with "as" so it is not read as one more role.
 */
export function membershipLabel(roles: readonly string[], employmentType: string): string {
	const type = employmentTypeLabel(employmentType).toLowerCase();
	return `${rolesInWords(roles)}, as ${/^[aeiou]/.test(type) ? 'an' : 'a'} ${type}`;
}

/**
 * The lenient lookup both helpers above are: the labeled word if the map
 * has one, otherwise the stored value with its first letter raised.
 */
function labelFor(options: readonly LabeledValue[], value: string): string {
	return options.find((option) => option.value === value)?.label ?? value.charAt(0).toLocaleUpperCase() + value.slice(1);
}

/**
 * Whether the session's caller holds the 'owner' role.
 */
export function isOwner(session: Pick<RoleSession, 'roles'>): boolean {
	return session.roles.includes('owner');
}

/**
 * Whether this session may do one of the five acts that need a second
 * factor (#1532): the archive, starting Practice deletion, erasing a
 * Client, vouching, and turning on "require MFA for all staff". Drawing
 * only, like every predicate here: the BFF's own seam refuses the act.
 *
 * Only a session that says `false` has none. `practices/[practiceId]/
 * +layout.ts` always sets the field; a session without it is a fixture
 * that predates it, and draws the act as it always has.
 */
export function hasSecondFactor(session: { secondFactor?: boolean }): boolean {
	return session.secondFactor !== false;
}

/**
 * Whether the session's caller holds the 'doula' role -- the role that
 * puts a person on a birth, and so the one that decides whether she has a
 * Visit of her own to log (#268). An Owner or Admin who does not hold it
 * schedules other people's Visits and has none of her own.
 */
/**
 * Whether a Visit of the reader's own puts the reader on the birth: a Doula,
 * and no contractor unless also Owner or Admin (the BFF's attachment rule).
 */
export function isAttachedByOwnVisit(session: { roles: string[]; isContractor: boolean }): boolean {
	return isDoula(session) && (!session.isContractor || isOwnerOrAdmin(session));
}

export function isDoula(session: Pick<RoleSession, 'roles'>): boolean {
	return session.roles.includes('doula');
}

/**
 * Whether the session's caller holds the 'owner' or 'admin' role.
 */
export function isOwnerOrAdmin(session: Pick<RoleSession, 'roles'>): boolean {
	return isOwner(session) || session.roles.includes('admin');
}

/**
 * Whether the session's caller may act on a Staff member or an Invitation
 * holding `targetRoles` (ADR-0006, #4250): an Owner on anyone, an Admin on
 * anyone who is not an Owner. The mirror of `requireRosterAuthority`
 * (api/internal/staffauth/rosterauthority.go).
 */
export function canActOnRoster(session: Pick<RoleSession, 'roles'>, targetRoles: readonly string[]): boolean {
	return isOwner(session) || (isOwnerOrAdmin(session) && !targetRoles.includes('owner'));
}

/**
 * The roles the session's caller may give: only an Owner gives Owner.
 */
export function rolesToGive(session: Pick<RoleSession, 'roles'>): readonly LabeledValue[] {
	return isOwner(session) ? ROLE_LABELS : ROLE_LABELS.filter((role) => role.value !== 'owner');
}

/**
 * What a roster page says in place of its form: to an Admin about an Owner,
 * `ownersAct`, and to anyone who is neither, `act`.
 */
export function rosterRefusal(session: Pick<RoleSession, 'roles'>, act: string, ownersAct: string): string {
	return isOwnerOrAdmin(session)
		? `Only a Practice owner can ${ownersAct}. Ask an owner of this Practice to do it.`
		: `Only a Practice owner or admin can ${act}. Ask an owner or admin of this Practice to do it.`;
}

/**
 * Whether the session's caller is a plain contractor Doula -- employment
 * type contractor, holding neither the owner nor admin role -- the
 * population ADR-0008 confines to what she is attached to, rather than
 * granting the Practice-wide ambient reach an owner, admin, or employee
 * Doula all hold.
 */
export function isAmbientContractor(session: RoleSession): boolean {
	return session.isContractor && !isOwnerOrAdmin(session);
}

/**
 * Whether a list of Visits or Clients is offered "Mine": she holds the
 * doula role, is not an ambient contractor (whose list is already only
 * hers), and another Doula holds the role at this Practice (#2675), since
 * with one Doula every Visit is hers. The Schedule reads it; the Clients
 * list draws the same rule with a Client count added.
 */
export function canNarrowToMine(session: RoleSession & { hasOtherDoulas?: boolean }): boolean {
	return isDoula(session) && !isAmbientContractor(session) && session.hasOtherDoulas !== false;
}

const ANY_DOULA = 'Any Doula';
export const YOU = 'You';

/**
 * The answers of a list's Doula filter (#3680): "Any Doula", then "You" where
 * the reader is a Doula and may narrow to her own, then the others where she
 * may pick one (an Owner or an Admin). One word for "Mine" on every list.
 * `isYouOffered` is a list's own answer to whether "You" can match anything.
 */
export function doulaFilterOptions(
	session: RoleSession & { staffId?: string; hasOtherDoulas?: boolean },
	doulas: readonly LabeledValue[],
	isPickerOffered: boolean,
	isYouOffered = canNarrowToMine(session)
): LabeledValue[] {
	const own = { value: session.staffId ?? '', label: YOU };
	const isOwnListed = doulas.some((doula) => doula.value === own.value);
	const others = isPickerOffered ? doulas.filter((doula) => doula.value !== own.value) : [];
	const isOwnOffered = isPickerOffered ? isOwnListed || isYouOffered : true;
	return [{ value: '', label: ANY_DOULA }, ...(isOwnOffered ? [own] : []), ...others];
}

/**
 * Whether the Doula filter is drawn on a list (#3680): a picker for an Owner
 * or an Admin where there is a choice, and for a Doula the filter that holds
 * "You" in the place of the old "Mine" switch. A list that at this moment can
 * match no Doula (`canPickMatch`), or not the reader (`isYouOffered`), says so.
 */
export function isDoulaFilterOffered(
	session: RoleSession & { hasOtherDoulas?: boolean; hasMultipleDoulas?: boolean },
	isPickerOffered: boolean,
	isApplied: boolean,
	{ canPickMatch = true, isYouOffered = canNarrowToMine(session) }: { canPickMatch?: boolean; isYouOffered?: boolean } = {}
): boolean {
	return (isPickerOffered && ((canPickMatch && hasDoulaChoice(session)) || isApplied)) || (isYouOffered && hasDoulaChoice(session));
}

/**
 * Whether the Practice holds two or more Doulas (#3122), so a Doula filter,
 * column or picker has a choice to offer. Only an explicit `false` says no,
 * so a fixture that predates the fact still draws the control.
 */
export function hasDoulaChoice(session: { hasMultipleDoulas?: boolean }): boolean {
	return session.hasMultipleDoulas !== false;
}

/**
 * Whether anyone besides the caller is on the Practice's Staff (#3122), for
 * what only another Staff member can cause. Only an explicit `false` says no.
 */
export function hasOtherStaff(session: { hasOtherStaff?: boolean }): boolean {
	return session.hasOtherStaff !== false;
}

/**
 * Whether anyone besides the caller holds Owner or Admin (#3148), for what
 * only another Owner or Admin is told or can do. Only an explicit `false`
 * says no.
 */
export function hasOtherOwnerOrAdmin(session: { hasOtherOwnerOrAdmin?: boolean }): boolean {
	return session.hasOtherOwnerOrAdmin !== false;
}

/**
 * Whether a way in to the Clients list or the Schedule arrives already
 * narrowed to "Mine" (#2870): a Doula who can narrow and is neither Owner nor
 * Admin, whose own work is what she opens the list for. The bare address stays
 * the whole Practice for every reader, so one shared link is one list.
 */
// eslint-disable-next-line unicorn-js/consistent-boolean-name -- named by the design call (#2869)
export function opensOnMine(session: RoleSession & { hasOtherDoulas?: boolean }): boolean {
	return canNarrowToMine(session) && !isOwnerOrAdmin(session);
}

/**
 * A way in to the Clients list or the Schedule, narrowed to "Mine" for the
 * reader `opensOnMine` names and left bare for everyone else.
 */
export function listEntryHref(
	path: string,
	session: RoleSession & { hasOtherDoulas?: boolean }
): string {
	return opensOnMine(session) ? `${path}?mine=true` : path;
}

/**
 * Whether a person holds all three roles, which is what signup gives the
 * person who sets a Practice up.
 */
export function hasEveryRole(session: Pick<RoleSession, 'roles'>): boolean {
	return ROLE_LABELS.every((role) => session.roles.includes(role.value));
}

/*
 * #290, moved by #2049: what holding every role means, said on the
 * Practice's first screen rather than on the signup journey. Read off
 * ROLE_LABELS -- the source MembershipFields draws its checkboxes from --
 * rather than spelling the three words out a second time.
 */
const roleNames = ROLE_LABELS.map((role) => role.label);
export const EVERY_ROLE_SENTENCE = `You hold every role — ${roleNames.slice(0, -1).join(', ')} and ${roleNames.at(-1)}. Anyone you invite holds only the roles you choose.`;
