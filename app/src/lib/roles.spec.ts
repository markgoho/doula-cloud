import { describe, it, expect } from 'vitest';
import {
	isDoula,
	hasSecondFactor,
	isOwner,
	isOwnerOrAdmin,
	isAmbientContractor,
	canActOnRoster,
	rolesToGive,
	rosterRefusal,
	canNarrowToMine,
	hasDoulaChoice,
	doulaFilterOptions,
	isDoulaFilterOffered,
	hasOtherOwnerOrAdmin,
	hasOtherStaff,
	opensOnMine,
	listEntryHref,
	ROLE_LABELS,
	EMPLOYMENT_TYPE_LABELS,
	roleLabel,
	rolesLabel,
	membershipSummary,
	rolesInWords,
	membershipLabel,
	employmentTypeLabel,
	type RoleSession
} from './roles';

function session(roles: string[], isContractor = false): RoleSession {
	return { roles, isContractor };
}

describe('isOwner', () => {
	it('is true for an owner', () => {
		expect(isOwner(session(['owner']))).toBe(true);
	});

	it('is false for an admin', () => {
		expect(isOwner(session(['admin']))).toBe(false);
	});

	it('is false for a plain doula', () => {
		expect(isOwner(session(['doula']))).toBe(false);
	});
});

describe('hasSecondFactor (#1532)', () => {
	it('is false only for a session that says it has none', () => {
		expect(hasSecondFactor({ secondFactor: false })).toBe(false);
		expect(hasSecondFactor({ secondFactor: true })).toBe(true);
		expect(hasSecondFactor({})).toBe(true);
	});
});

describe('isOwnerOrAdmin', () => {
	it('is true for an owner', () => {
		expect(isOwnerOrAdmin(session(['owner']))).toBe(true);
	});

	it('is true for an admin', () => {
		expect(isOwnerOrAdmin(session(['admin']))).toBe(true);
	});

	it('is false for a plain doula', () => {
		expect(isOwnerOrAdmin(session(['doula']))).toBe(false);
	});

	it('is false with no roles at all', () => {
		expect(isOwnerOrAdmin(session([]))).toBe(false);
	});
});

describe('the roster rule (#4250)', () => {
	it.each([
		[['owner'], ['owner'], true],
		[['owner'], ['doula'], true],
		[['admin'], ['admin', 'doula'], true],
		[['admin'], [], true],
		[['admin'], ['admin', 'owner'], false],
		[['doula'], ['doula'], false]
	])('canActOnRoster: %j on %j is %s', (actor, target, expected) => {
		expect(canActOnRoster(session(actor), target)).toBe(expected);
	});

	it('gives Owner only to an Owner to give', () => {
		expect(rolesToGive(session(['owner'])).map((role) => role.value)).toEqual(['owner', 'admin', 'doula']);
		expect(rolesToGive(session(['admin'])).map((role) => role.value)).toEqual(['admin', 'doula']);
	});

	it('names who can, for an Admin and for a Doula', () => {
		expect(rosterRefusal(session(['admin']), 'change roles', "change an owner's roles")).toBe(
			"Only a Practice owner can change an owner's roles. Ask an owner of this Practice to do it."
		);
		expect(rosterRefusal(session(['doula']), 'change roles', "change an owner's roles")).toBe(
			'Only a Practice owner or admin can change roles. Ask an owner or admin of this Practice to do it.'
		);
	});
});

describe('canNarrowToMine', () => {
	it('is offered to a Doula who is not a contractor, where another Doula holds the role', () => {
		expect(canNarrowToMine(session(['doula']))).toBe(true);
		expect(canNarrowToMine(session(['owner', 'doula']))).toBe(true);
	});

	it('is not offered to a reader who holds no doula role, or whose list is already only hers', () => {
		expect(canNarrowToMine(session(['admin']))).toBe(false);
		expect(canNarrowToMine(session(['doula'], true))).toBe(false);
	});

	it('is not offered at a Practice with one Doula, since every Visit is hers', () => {
		expect(canNarrowToMine({ ...session(['doula']), hasOtherDoulas: false })).toBe(false);
	});
});

describe('doulaFilterOptions and isDoulaFilterOffered (#3680)', () => {
	const doulas = [
		{ value: 'me', label: 'Renata Alvarez' },
		{ value: 'other', label: 'Priya Raman' }
	];

	it('gives a Doula who may not pick others "Any Doula" and "You"', () => {
		expect(doulaFilterOptions({ ...session(['doula']), staffId: 'me' }, [], false)).toEqual([
			{ value: '', label: 'Any Doula' },
			{ value: 'me', label: 'You' }
		]);
	});

	it('names a reader whose id is not known "You" with no value', () => {
		expect(doulaFilterOptions(session(['doula']), [], false)[1]).toEqual({ value: '', label: 'You' });
	});

	it('names the reader "You" in the list an Owner picks from, and the rest by name', () => {
		expect(doulaFilterOptions({ ...session(['owner', 'doula']), staffId: 'me' }, doulas, true)).toEqual([
			{ value: '', label: 'Any Doula' },
			{ value: 'me', label: 'You' },
			{ value: 'other', label: 'Priya Raman' }
		]);
	});

	it('gives an Admin who is no Doula the others and no "You"', () => {
		expect(doulaFilterOptions({ ...session(['admin']), staffId: 'boss' }, doulas, true).map((option) => option.label)).toEqual([
			'Any Doula',
			'Renata Alvarez',
			'Priya Raman'
		]);
	});

	it('draws the filter for a picker where there is a choice or one is applied, and for a Doula who can narrow', () => {
		expect(isDoulaFilterOffered(session(['owner']), true, false)).toBe(true);
		expect(isDoulaFilterOffered({ ...session(['owner']), hasMultipleDoulas: false }, true, false)).toBe(false);
		expect(isDoulaFilterOffered({ ...session(['owner']), hasMultipleDoulas: false }, true, true)).toBe(true);
		expect(isDoulaFilterOffered(session(['doula']), false, false)).toBe(true);
		expect(isDoulaFilterOffered({ ...session(['doula']), hasOtherDoulas: false }, false, false)).toBe(false);
	});

	it('takes a list\'s own word for what it can match (#4120)', () => {
		const owner = session(['owner', 'doula']);
		expect(isDoulaFilterOffered(owner, true, false, { canPickMatch: false, isYouOffered: false })).toBe(false);
		expect(isDoulaFilterOffered(owner, true, true, { canPickMatch: false, isYouOffered: false })).toBe(true);
		expect(isDoulaFilterOffered(owner, true, false, { canPickMatch: false })).toBe(true);
		expect(isDoulaFilterOffered(session(['doula']), false, false, { isYouOffered: false })).toBe(false);
		expect(doulaFilterOptions({ ...owner, staffId: 'new' }, doulas, true, false).map((option) => option.label)).not.toContain('You');
	});
});

describe('hasDoulaChoice and hasOtherStaff', () => {
	it.each([
		[{ hasMultipleDoulas: true }, true],
		[{ hasMultipleDoulas: false }, false],
		[{}, true]
	])('hasDoulaChoice(%j) is %s', (who, expected) => {
		expect(hasDoulaChoice(who)).toBe(expected);
	});

	it.each([
		[{ hasOtherStaff: true }, true],
		[{ hasOtherStaff: false }, false],
		[{}, true]
	])('hasOtherStaff(%j) is %s', (who, expected) => {
		expect(hasOtherStaff(who)).toBe(expected);
	});

	it.each([
		[{ hasOtherOwnerOrAdmin: true }, true],
		[{ hasOtherOwnerOrAdmin: false }, false],
		[{}, true]
	])('hasOtherOwnerOrAdmin(%j) is %s', (who, expected) => {
		expect(hasOtherOwnerOrAdmin(who)).toBe(expected);
	});
});

describe('opensOnMine and listEntryHref', () => {
	it('opens on Mine for a Doula who is neither Owner nor Admin', () => {
		expect(opensOnMine(session(['doula']))).toBe(true);
		expect(listEntryHref('/clients', session(['doula']))).toBe('/clients?mine=true');
	});

	it.each([
		['an Owner who is a Doula', session(['owner', 'doula'])],
		['an Admin who is a Doula', session(['admin', 'doula'])],
		['an Admin', session(['admin'])],
		['a contractor', session(['doula'], true)],
		['a Doula with no other Doula', { ...session(['doula']), hasOtherDoulas: false }]
	])('leaves the bare address for %s', (_who, who) => {
		expect(opensOnMine(who)).toBe(false);
		expect(listEntryHref('/clients', who)).toBe('/clients');
	});
});

describe('isAmbientContractor', () => {
	it('is true for a contractor doula holding neither owner nor admin', () => {
		expect(isAmbientContractor(session(['doula'], true))).toBe(true);
	});

	it('is false for an employee doula', () => {
		expect(isAmbientContractor(session(['doula'], false))).toBe(false);
	});

	// ADR-0017's solo-Practice case: an Owner whose own Membership also
	// carries contractor employment type keeps the ambient reach her role
	// grants -- the same carve-out staffauth.Reader.IsAmbientContractor
	// makes on the api tier.
	it('is false for an owner who also holds contractor employment type', () => {
		expect(isAmbientContractor(session(['owner'], true))).toBe(false);
	});

	it('is false for an admin who also holds contractor employment type', () => {
		expect(isAmbientContractor(session(['admin', 'doula'], true))).toBe(false);
	});

	it('is true for a contractor with no roles at all -- holding neither owner nor admin', () => {
		expect(isAmbientContractor(session([], true))).toBe(true);
	});
});

describe('ROLE_LABELS', () => {
	it('names all three stored role values, owner first', () => {
		expect(ROLE_LABELS).toEqual([
			{ value: 'owner', label: 'Owner' },
			{ value: 'admin', label: 'Admin' },
			{ value: 'doula', label: 'Doula' }
		]);
	});
});

describe('EMPLOYMENT_TYPE_LABELS', () => {
	it('names both stored employment-type values', () => {
		expect(EMPLOYMENT_TYPE_LABELS).toEqual([
			{ value: 'employee', label: 'Employee' },
			{ value: 'contractor', label: 'Contractor' }
		]);
	});
});

describe('roleLabel', () => {
	it.each([
		['owner', 'Owner'],
		['admin', 'Admin'],
		['doula', 'Doula']
	])('writes %s as "%s"', (role, expected) => {
		expect(roleLabel(role)).toBe(expected);
	});

	// A role the BFF grows before this map catches up still prints, rather
	// than throwing or vanishing from a person's own list of what she is.
	it('capitalizes an unrecognized role rather than throwing', () => {
		expect(roleLabel('midwife')).toBe('Midwife');
	});
});

describe('rolesLabel', () => {
	it.each([
		[['owner', 'admin'], 'Owner, Admin'],
		[['owner', 'admin', 'doula'], 'Owner, Admin, Doula'],
		[['doula'], 'Doula'],
		[['midwife'], 'Midwife'],
		[[], '']
	])('writes %s as "%s"', (roles, expected) => {
		expect(rolesLabel(roles)).toBe(expected);
	});
});

describe('rolesInWords', () => {
	it.each([
		[['doula'], 'Doula'],
		[['owner', 'doula'], 'Owner and Doula'],
		[['owner', 'admin', 'doula'], 'Owner, Admin and Doula'],
		[[], '']
	])('writes %s as "%s"', (roles, expected) => {
		expect(rolesInWords(roles)).toBe(expected);
	});
});

describe('membershipLabel (#2266)', () => {
	it.each([
		[['doula'], 'contractor', 'Doula, as a contractor'],
		[['doula'], 'employee', 'Doula, as an employee'],
		[['owner', 'admin', 'doula'], 'employee', 'Owner, Admin and Doula, as an employee']
	])('writes %s and %s as "%s"', (roles, employmentType, expected) => {
		expect(membershipLabel(roles, employmentType)).toBe(expected);
	});
});

describe('employmentTypeLabel', () => {
	it.each([
		['employee', 'Employee'],
		['contractor', 'Contractor']
	])('writes %s as "%s"', (employmentType, expected) => {
		expect(employmentTypeLabel(employmentType)).toBe(expected);
	});

	it('capitalizes an unrecognized employment type rather than throwing', () => {
		expect(employmentTypeLabel('apprentice')).toBe('Apprentice');
	});
});

describe('isDoula', () => {
	it('is true for a Staff member holding the doula role', () => {
		expect(isDoula({ roles: ['admin', 'doula'] })).toBe(true);
	});

	// The Owner or Admin who is not a Doula: she schedules other people's
	// Visits and has none of her own to log (#268).
	it('is false for an Owner or Admin who does not hold it', () => {
		expect(isDoula({ roles: ['owner', 'admin'] })).toBe(false);
	});
});

describe('membershipSummary', () => {
	it.each([
		[['doula'], 'employee', 'Doula'],
		[['doula'], 'contractor', 'Doula, contractor'],
		[['owner', 'admin', 'doula'], 'employee', 'Owner, Admin and Doula'],
		[['admin'], 'employee', 'Admin'],
		[['owner', 'doula'], 'contractor', 'Owner and Doula, contractor'],
		[[], 'employee', 'No roles yet']
	])('reads %j as %s: %s', (roles, employmentType, expected) => {
		expect(membershipSummary(roles, employmentType)).toBe(expected);
	});
});
