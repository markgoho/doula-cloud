package staffauth

import "slices"

// Reader is an unforgeable claim of a caller's roles and employment type
// at the Practice a request is scoped to. staffauth.Middleware is the
// only production constructor: it runs the one practice_memberships
// query a request needs and places the resulting Reader on the request
// context, reached through ReaderFrom. NewReader exists alongside it so
// a test can build a Reader for an arbitrary role/employment-type
// combination directly, without seeding a Practice and a membership row
// just to prove what one of Reader's own methods decides.
type Reader struct {
	staffID        string
	roles          []string
	employmentType string
}

// NewReader constructs a Reader directly from roles and employmentType,
// with no database access -- the shape a test needs, not a handler.
// staffauth.Middleware builds its own Reader the same way, from the one
// row its request-scoped query already read.
func NewReader(staffID string, roles []string, employmentType string) Reader {
	return Reader{staffID: staffID, roles: roles, employmentType: employmentType}
}

// Has reports whether the Reader's caller holds role.
func (r Reader) Has(role string) bool {
	return slices.Contains(r.roles, role)
}

// Roles reports every role the Reader's caller holds at the resolved
// Practice, never nil -- so a caller that JSON-encodes it (the practice
// session endpoint) sends "[]" rather than "null" for a Staff member with
// no roles.
func (r Reader) Roles() []string {
	if r.roles == nil {
		return []string{}
	}
	return r.roles
}

// EmploymentType reports the Employment type on the caller's Membership
// at the resolved Practice, as the column holds it. It is for a rule that
// reads the type as a value and shares that rule with a read of another
// person's Membership (attachment.Membership, #1598); a caller that asks
// only "is she a contractor" uses IsContractor.
func (r Reader) EmploymentType() string {
	return r.employmentType
}

// IsContractor reports whether the Reader's caller's membership at the
// resolved Practice is employment_type = 'contractor'. It is the
// Employment type as a fact, and it is NOT a reach rule: Employment type
// is independent of roles (GLOSSARY.md), so an Owner or an Admin may be a
// contractor, and she reaches the whole Practice. A caller that decides
// what a person reaches (a narrowed list, a refused read or write) uses
// IsAmbientContractor. A bare call here has narrowed an Owner to her own
// Attachments two times (#742, #1635), so api/.golangci.yml's forbidigo
// rule refuses a new one: a caller that reads the fact on purpose
// carries //nolint:forbidigo and says what it decides.
func (r Reader) IsContractor() bool {
	return r.employmentType == "contractor"
}

// IsOwner reports whether the Reader's caller holds the owner role.
func (r Reader) IsOwner() bool {
	return r.Has(roleOwner)
}

// IsOwnerOrAdmin reports whether the Reader's caller holds the owner or
// admin role -- ADR-0008's other ambient-reach population, alongside an
// employee Doula. Replaces the "Has(owner) || Has(admin)" predicate that
// used to be copied at each call site that needed it.
func (r Reader) IsOwnerOrAdmin() bool {
	return r.Has(roleOwner) || r.Has(roleAdmin)
}

// IsAmbientContractor reports whether the Reader's caller is a plain
// contractor Doula -- employment_type contractor, holding neither the
// owner nor admin role -- the population ADR-0008 confines to what she
// is attached to, rather than granting the Practice-wide ambient reach an
// owner, admin, or employee Doula all hold. Replaces the "contractor and
// not owner and not admin" predicate that used to be copied at each call
// site that needed it.
func (r Reader) IsAmbientContractor() bool {
	return r.IsContractor() && !r.IsOwnerOrAdmin() //nolint:forbidigo // this is the reach predicate itself: the Employment type fact, joined with the roles
}
