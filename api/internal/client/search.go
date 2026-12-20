package client

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode"

	"golang.org/x/text/unicode/norm"

	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/engagementstatus"
	"doula-cloud/api/internal/pagecursor"
	"doula-cloud/api/internal/staffauth"
)

const (
	searchLimit = 20
	// searchScanCap bounds the rows a name search reads, newest first: about twice the 5,000 Clients the perf specs call well past a fourteen-doula agency.
	searchScanCap = 10000
)

// SearchBox names a box of Find a Client, as a match reports which boxes it matched in full.
type SearchBox string

const (
	boxName        SearchBox = "name"
	boxDateOfBirth SearchBox = "dateOfBirth"
	boxEmail       SearchBox = "email"
	boxPhone       SearchBox = "phone"
)

// SearchRequest is the four boxes of Find a Client, in a body so none of it reaches a URL log (#1829).
type SearchRequest struct {
	Name        string `json:"name"`
	DateOfBirth string `json:"dateOfBirth"`
	Email       string `json:"email"`
	Phone       string `json:"phone"`
	// Cursor is the NextCursor of the page before; empty asks for the first page.
	Cursor string `json:"cursor,omitempty"`
}

// LatestCare is the care a search result last had: the newest open one, else the newest finished one.
type LatestCare struct {
	Kind       engagementkind.Kind     `json:"kind"`
	State      engagementstatus.Status `json:"state"`
	EndedAt    *time.Time              `json:"endedAt,omitempty"`
	DoulaNames []string                `json:"doulaNames"`
}

// SearchMatch is one search result and why it is one. It carries the names
// and the care a result line prints and nothing more of her: no contact
// details, address, date of birth or Practice-question answers.
type SearchMatch struct {
	ID               string              `json:"id"`
	GivenName        string              `json:"givenName"`
	FamilyName       string              `json:"familyName"`
	PreferredName    string              `json:"preferredName"`
	CreatedAt        time.Time           `json:"createdAt"`
	Engagements      []EngagementSummary `json:"engagements"`
	Matched          []SearchBox         `json:"matched"`
	PartialName      bool                `json:"partialName,omitempty"`
	MatchedLegalName bool                `json:"matchedLegalName,omitempty"`
	LatestCare       *LatestCare         `json:"latestCare,omitempty"`
	// CareDoulaNames is every Doula who held any of her care, the latest care's first, each once; it is set only when she has more than one piece of care.
	CareDoulaNames []string `json:"careDoulaNames,omitempty"`
	// WaitingRequestKinds is the kind of each request for care that waits for approval, as the Clients list's own PendingRequestKinds reads it.
	WaitingRequestKinds []engagementkind.Kind `json:"waitingRequestKinds,omitempty"`
	ErasedAt            *time.Time            `json:"erasedAt,omitempty"`
}

// SearchResponse is the best searchLimit matches and how many more matched.
type SearchResponse struct {
	Matches   []SearchMatch `json:"matches"`
	MoreCount int           `json:"moreCount"`
	// NextCursor asks for the page after this one; absent on the last page.
	NextCursor *string `json:"nextCursor,omitempty"`
}

// SearchHandler is the search that fronts intake (ADR-0017); a POST so that what was typed stays out of the URL.
func SearchHandler() apierr.Endpoint[SearchResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[SearchResponse], r *http.Request, c staffauth.Call) {
		if c.Reader.IsAmbientContractor() {
			apierr.WriteError(w, "You contract for this Practice, so you cannot search its Clients. Work reaches you as an Offer.", http.StatusForbidden)
			return
		}

		var req SearchRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		out, err := SearchClients(r.Context(), c.Tx, c.PracticeID, req)
		if errors.Is(err, errSearchCursor) {
			apierr.WriteError(w, pagecursor.MsgInvalidCursor, http.StatusBadRequest)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
			return
		}
		w.JSON(http.StatusOK, out)
	})
}

func foldName(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(s)) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func searchWords(box string) []string {
	var words []string
	for _, field := range strings.FieldsFunc(box, func(r rune) bool { return unicode.IsSpace(r) || r == ',' }) {
		if folded := foldName(field); folded != "" {
			words = append(words, folded)
		}
	}
	return words
}

type searchCandidate struct {
	id                                         string
	dob, email, phone                          string
	erasedAt                                   sql.NullTime
	foldedGiven, foldedFamily, foldedPreferred string
	matched                                    []SearchBox
	partialName, legalName, full               bool
	wordsFound                                 int
}

const erasedSearchWord = "erased"

// SearchClients ranks the Practice's live and erased Clients against the typed boxes.
func SearchClients(ctx context.Context, tx *sql.Tx, practiceID string, req SearchRequest) (SearchResponse, error) {
	words := searchWords(req.Name)
	dob := strings.TrimSpace(req.DateOfBirth)
	email := strings.ToLower(strings.TrimSpace(req.Email))
	phone := strings.TrimSpace(req.Phone)
	phoneWanted := phoneKey(phone)
	if _, err := time.Parse(time.DateOnly, dob); err != nil {
		dob = ""
	}
	if len(words) == 0 && dob == "" && email == "" && phoneWanted == "" {
		return SearchResponse{Matches: []SearchMatch{}}, nil
	}

	candidates, err := readSearchCandidates(ctx, tx, practiceID, len(words) > 0, dob, email, phoneWanted)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return SearchResponse{}, err
	}

	boxesTyped := 0
	for _, typed := range []bool{len(words) > 0, dob != "", email != "", phoneWanted != ""} {
		if typed {
			boxesTyped++
		}
	}
	ranked := candidates[:0]
	for i := range candidates {
		cand := &candidates[i]
		cand.score(words, dob, email, phoneWanted)
		cand.full = len(cand.matched) == boxesTyped
		if len(cand.matched) > 0 || cand.partialName {
			ranked = append(ranked, *cand)
		}
	}
	sort.SliceStable(ranked, func(i, j int) bool {
		return ranked[i].position().before(ranked[j].position())
	})

	out := SearchResponse{Matches: []SearchMatch{}}
	if req.Cursor != "" {
		after, err := decodeSearchCursor(req.Cursor)
		if err != nil {
			return SearchResponse{}, err
		}
		start := slices.IndexFunc(ranked, func(c searchCandidate) bool { return after.before(c.position()) })
		if start < 0 {
			start = len(ranked)
		}
		ranked = ranked[start:]
	}
	if len(ranked) > searchLimit {
		out.MoreCount = len(ranked) - searchLimit
		ranked = ranked[:searchLimit]
		next := ranked[searchLimit-1].position().encode()
		out.NextCursor = &next
	}
	if len(ranked) == 0 {
		return out, nil
	}
	if out.Matches, err = loadSearchMatches(ctx, tx, ranked); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return SearchResponse{}, err
	}
	return out, nil
}

var errSearchCursor = errors.New("client: invalid search cursor")

const searchCursorOrder = "search"

// searchPosition is where a row sorts: the tuple the ranking orders by, with the id as the final tiebreak, so the order is total. A cursor is the last row's position, so the next page survives that row leaving the results.
type searchPosition struct {
	full           bool
	matched, found int
	family, given  string
	id             string
}

func (c *searchCandidate) position() searchPosition {
	return searchPosition{full: c.full, matched: len(c.matched), found: c.wordsFound, family: c.foldedFamily, given: c.foldedGiven, id: c.id}
}

func (a searchPosition) before(b searchPosition) bool {
	switch {
	case a.full != b.full:
		return a.full
	case a.matched != b.matched:
		return a.matched > b.matched
	case a.found != b.found:
		return a.found > b.found
	case a.family != b.family:
		return a.family < b.family
	case a.given != b.given:
		return a.given < b.given
	}
	return a.id < b.id
}

func (a searchPosition) encode() string {
	return pagecursor.EncodeKeyed(searchCursorOrder, []string{strconv.FormatBool(a.full), strconv.Itoa(a.matched), strconv.Itoa(a.found), a.family, a.given}, a.id)
}

func decodeSearchCursor(cursor string) (searchPosition, error) {
	keyed, err := pagecursor.DecodeKeyed(cursor, searchCursorOrder)
	if err != nil || len(keyed.Keys) != 5 {
		return searchPosition{}, errSearchCursor
	}
	full, errFull := strconv.ParseBool(keyed.Keys[0])
	matched, errMatched := strconv.Atoi(keyed.Keys[1])
	found, errFound := strconv.Atoi(keyed.Keys[2])
	if errFull != nil || errMatched != nil || errFound != nil {
		return searchPosition{}, errSearchCursor
	}
	return searchPosition{full: full, matched: matched, found: found, family: keyed.Keys[3], given: keyed.Keys[4], id: keyed.ID}, nil
}

func (c *searchCandidate) score(words []string, dob, email, phoneWanted string) {
	c.matched = []SearchBox{}
	if len(words) > 0 {
		found, legal := 0, 0
		for _, word := range words {
			if c.erasedAt.Valid {
				if word == erasedSearchWord {
					found++
					legal++
				}
				continue
			}
			if strings.Contains(c.foldedGiven, word) || strings.Contains(c.foldedFamily, word) || strings.Contains(c.foldedPreferred, word) {
				found++
			}
			if strings.Contains(c.foldedGiven, word) || strings.Contains(c.foldedFamily, word) {
				legal++
			}
		}
		c.wordsFound = found
		switch {
		case found == len(words):
			c.matched = append(c.matched, boxName)
			c.legalName = legal == len(words)
		case found > 0:
			c.partialName = true
		}
	}
	if dob != "" && c.dob == dob {
		c.matched = append(c.matched, boxDateOfBirth)
	}
	if email != "" && strings.ToLower(c.email) == email {
		c.matched = append(c.matched, boxEmail)
	}
	if phoneWanted != "" && phoneKey(c.phone) == phoneWanted {
		c.matched = append(c.matched, boxPhone)
	}
}

func readSearchCandidates(ctx context.Context, tx *sql.Tx, practiceID string, scanAll bool, dob, email, phoneKeyWanted string) ([]searchCandidate, error) {
	rows, err := tx.QueryContext(ctx,
		`SELECT id, given_name, family_name, preferred_name, date_of_birth::text, email, phone, erased_at
		 FROM clients
		 WHERE practice_id = $1
		   AND standing IN ('live', 'erased')
		   AND ($2 OR (
		       (NULLIF($3, '')::date IS NOT NULL AND date_of_birth = NULLIF($3, '')::date)
		    OR ($4 <> '' AND lower(email) = $4)
		    OR ($5 <> '' AND regexp_replace(coalesce(phone, ''), '\D', '', 'g') IN ($5, '1' || $5))
		   ))
		 ORDER BY created_at DESC, id DESC
		 LIMIT $6`,
		practiceID, scanAll, dob, email, phoneKeyWanted, searchScanCap,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read search candidates: %w", err)
	}
	defer func() { _ = rows.Close() }()

	var out []searchCandidate
	for rows.Next() {
		var c searchCandidate
		var given string
		var family, pref, dobText, mail, tel sql.NullString
		if err := rows.Scan(&c.id, &given, &family, &pref, &dobText, &mail, &tel, &c.erasedAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan search candidate: %w", err)
		}
		c.dob, c.email, c.phone = dobText.String, mail.String, tel.String
		c.foldedGiven, c.foldedFamily, c.foldedPreferred = foldName(given), foldName(family.String), foldName(pref.String)
		out = append(out, c)
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate search candidates: %w", err)
	}
	return out, nil
}

func loadSearchMatches(ctx context.Context, tx *sql.Tx, ranked []searchCandidate) ([]SearchMatch, error) {
	placeholders := make([]string, len(ranked))
	args := make([]any, len(ranked))
	for i, cand := range ranked {
		placeholders[i] = fmt.Sprintf("$%d", i+1)
		args[i] = cand.id
	}
	rows, err := tx.QueryContext(ctx,
		`SELECT id, given_name, family_name, preferred_name, created_at FROM clients WHERE id IN (`+strings.Join(placeholders, ", ")+`)`, //nolint:gosec // the only interpolated text is numeric placeholder indices this function computed; the ids ride args
		args...,
	)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read search matches: %w", err)
	}
	defer func() { _ = rows.Close() }()

	records := map[string]SearchMatch{}
	for rows.Next() {
		var rec SearchMatch
		var family, preferred sql.NullString
		if err := rows.Scan(&rec.ID, &rec.GivenName, &family, &preferred, &rec.CreatedAt); err != nil {
			// coverage:ignore reason: row scan failure, not exercised by unit tests
			return nil, fmt.Errorf("client: scan search match: %w", err)
		}
		rec.FamilyName, rec.PreferredName = family.String, preferred.String
		records[rec.ID] = rec
	}
	if err := rows.Err(); err != nil {
		// coverage:ignore reason: row iteration failure, not exercised by unit tests
		return nil, fmt.Errorf("client: iterate search matches: %w", err)
	}
	_ = rows.Close()

	matches := make([]SearchMatch, 0, len(ranked))
	for _, cand := range ranked {
		m := records[cand.id]
		m.Matched, m.PartialName, m.MatchedLegalName = cand.matched, cand.partialName, cand.legalName
		if cand.erasedAt.Valid {
			m.ErasedAt = &cand.erasedAt.Time
		}
		engagements, err := ListEngagementsForClient(ctx, tx, cand.id)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		m.Engagements = engagements
		if m.LatestCare, err = latestCare(ctx, tx, engagements); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		if m.CareDoulaNames, err = careDoulaNames(ctx, tx, engagements); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		if m.WaitingRequestKinds, err = waitingRequestKinds(ctx, tx, cand.id); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		matches = append(matches, m)
	}
	return matches, nil
}

func careComesFirst(a, b *EngagementSummary) bool {
	aOpen, bOpen := a.Status != engagementstatus.Completed, b.Status != engagementstatus.Completed
	if aOpen != bOpen {
		return aOpen
	}
	return a.CreatedAt.After(b.CreatedAt)
}

func latestCare(ctx context.Context, tx *sql.Tx, engagements []EngagementSummary) (*LatestCare, error) {
	var latest *EngagementSummary
	for i := range engagements {
		if latest == nil || careComesFirst(&engagements[i], latest) {
			latest = &engagements[i]
		}
	}
	if latest == nil {
		return nil, nil //nolint:nilnil // no care yet is this function's real answer
	}
	names, err := engagementDoulaNames(ctx, tx, latest)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, err
	}
	return &LatestCare{Kind: latest.Kind, State: latest.Status, EndedAt: latest.EndedAt, DoulaNames: names}, nil
}

func careDoulaNames(ctx context.Context, tx *sql.Tx, engagements []EngagementSummary) ([]string, error) {
	if len(engagements) < 2 {
		return nil, nil
	}
	return allCareDoulaNames(ctx, tx, engagements)
}

func allCareDoulaNames(ctx context.Context, tx *sql.Tx, engagements []EngagementSummary) ([]string, error) {
	ordered := slices.Clone(engagements)
	sort.SliceStable(ordered, func(i, j int) bool { return careComesFirst(&ordered[i], &ordered[j]) })
	seen := map[string]bool{}
	names := []string{}
	for i := range ordered {
		held, err := engagementDoulaNames(ctx, tx, &ordered[i])
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return nil, err
		}
		for _, name := range held {
			if !seen[name] {
				seen[name] = true
				names = append(names, name)
			}
		}
	}
	return names, nil
}

func engagementDoulaNames(ctx context.Context, tx *sql.Tx, e *EngagementSummary) ([]string, error) {
	var doulas sql.NullString
	if err := tx.QueryRowContext(ctx,
		`SELECT (SELECT `+DoulaAgg+`
		         FROM engagement_attachments ea
		         JOIN staff s ON s.id = ea.staff_id
		         WHERE ea.engagement_id = $1
		           AND CASE WHEN $2 = 'completed'
		                    THEN ea.origin = 'granted' AND ea.state = 'ended' AND ea.ended_reason = 'engagement_completed'
		                    ELSE ea.state = 'granted' END)`, e.EngagementID, string(e.Status),
	).Scan(&doulas); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read care doulas: %w", err)
	}
	names := []string{}
	if doulas.Valid {
		names, _ = SplitDoulas(doulas.String)
	}
	return names, nil
}

func waitingRequestKinds(ctx context.Context, tx *sql.Tx, clientID string) ([]engagementkind.Kind, error) {
	var kinds sql.NullString
	if err := tx.QueryRowContext(ctx,
		`SELECT string_agg(r.kind::text, ',' ORDER BY r.kind) FROM engagement_requests r WHERE r.client_id = $1 AND r.state = 'pending'`, clientID,
	).Scan(&kinds); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, fmt.Errorf("client: read waiting requests: %w", err)
	}
	if !kinds.Valid {
		return nil, nil
	}
	var waiting []engagementkind.Kind
	for kind := range strings.SplitSeq(kinds.String, ",") {
		waiting = append(waiting, engagementkind.Kind(kind))
	}
	return waiting, nil
}
