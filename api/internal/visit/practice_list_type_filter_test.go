package visit_test

import (
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
	"time"

	"doula-cloud/api/internal/engagementkind"
	"doula-cloud/api/internal/fixture"
	"doula-cloud/api/internal/reqtest"
	"doula-cloud/api/internal/testdb"
	"doula-cloud/api/internal/visit"
)

const typeParameter = "type"

type typeCase struct {
	name     string
	at       time.Time
	endsOn   string
	want     visit.Type
	minutes  int
	recorded visit.Type
	kind     engagementkind.Kind
}

// typeCases is the one table the Go rule and the SQL are both held to. The
// Practice's zone is behind UTC, so the instants sit either side of its
// midnight, not UTC's.
func typeCases() []typeCase {
	const ended = "2026-03-15"
	return []typeCase{
		{"no end date", time.Date(2026, 3, 20, 14, 0, 0, 0, time.UTC), "", visit.TypePrenatal, 0, "", engagementkind.Birth},
		{"a day before", time.Date(2026, 3, 14, 14, 0, 0, 0, time.UTC), ended, visit.TypePrenatal, 0, "", engagementkind.Birth},
		{"last minute of the day before", time.Date(2026, 3, 15, 3, 59, 0, 0, time.UTC), ended, visit.TypePrenatal, 0, "", engagementkind.Birth},
		{"first minute of the birth day", time.Date(2026, 3, 15, 4, 0, 0, 0, time.UTC), ended, visit.TypeBirth, 0, "", engagementkind.Birth},
		{"evening of the birth day, already the next day in UTC", time.Date(2026, 3, 16, 2, 0, 0, 0, time.UTC), ended, visit.TypeBirth, 0, "", engagementkind.Birth},
		{"first minute of the next day", time.Date(2026, 3, 16, 4, 0, 0, 0, time.UTC), ended, visit.TypePostpartum, 0, "", engagementkind.Birth},
		{"a week after", time.Date(2026, 3, 22, 14, 0, 0, 0, time.UTC), ended, visit.TypePostpartum, 0, "", engagementkind.Birth},
		{"10pm to 4am across the birth day's midnight", time.Date(2026, 3, 15, 2, 0, 0, 0, time.UTC), ended, visit.TypeBirth, 360, "", engagementkind.Birth},
		{"ends at the birth day's midnight", time.Date(2026, 3, 15, 2, 0, 0, 0, time.UTC), ended, visit.TypePrenatal, 120, "", engagementkind.Birth},
		{"ends a minute past it", time.Date(2026, 3, 15, 2, 0, 0, 0, time.UTC), ended, visit.TypeBirth, 121, "", engagementkind.Birth},
		{"an afternoon hour the day before", time.Date(2026, 3, 14, 18, 0, 0, 0, time.UTC), ended, visit.TypePrenatal, 60, "", engagementkind.Birth},
		{"false labor past midnight, said to be prenatal", time.Date(2026, 3, 15, 2, 0, 0, 0, time.UTC), ended, visit.TypePrenatal, 360, visit.TypePrenatal, engagementkind.Birth},
		{"the evening of the birth day, said to be postpartum", time.Date(2026, 3, 16, 1, 0, 0, 0, time.UTC), ended, visit.TypePostpartum, 60, visit.TypePostpartum, engagementkind.Birth},
		{"said to be the birth with no end date", time.Date(2026, 3, 21, 14, 0, 0, 0, time.UTC), "", visit.TypeBirth, 0, visit.TypeBirth, engagementkind.Birth},
		{"postpartum work with no end date", time.Date(2026, 3, 20, 3, 0, 0, 0, time.UTC), "", visit.TypePostpartum, 480, "", engagementkind.Postpartum},
		{"postpartum work before the day of the birth", time.Date(2026, 3, 14, 14, 0, 0, 0, time.UTC), ended, visit.TypePostpartum, 0, "", engagementkind.Postpartum},
		{"postpartum work on the day of the birth", time.Date(2026, 3, 15, 14, 0, 0, 0, time.UTC), ended, visit.TypePostpartum, 0, "", engagementkind.Postpartum},
		{"postpartum work, said to be prenatal", time.Date(2026, 3, 21, 14, 0, 0, 0, time.UTC), "", visit.TypePrenatal, 0, visit.TypePrenatal, engagementkind.Postpartum},
	}
}

func visitTypes() []visit.Type {
	return []visit.Type{visit.TypePrenatal, visit.TypeBirth, visit.TypePostpartum}
}

func (f *scheduleEnv) readType(visitType visit.Type) visit.PracticeScheduleResponse {
	f.T.Helper()
	params := typeWindow()
	params.Set(typeParameter, string(visitType))
	return f.readSchedule(params)
}

// TestPracticeSchedule_TypeSelectsWhatDeriveTypeSays holds the SQL CASE in
// scheduleFromWhere and DeriveType to the same cases, in the Practice's zone.
func TestPracticeSchedule_TypeSelectsWhatDeriveTypeSays(t *testing.T) {
	f := newScheduleEnv(t, fixture.Owner())
	zone := seededPracticeZone(t)
	if _, offset := time.Date(2026, 3, 15, 12, 0, 0, 0, zone).Zone(); offset >= 0 {
		t.Fatalf("the seeded zone is not behind UTC (offset %d)", offset)
	}
	setPregnancyEnded(t, f.DB, f.engagementA, "live_birth", "2026-03-15")

	postpartumOpen := f.AnotherEngagement(fixture.NewClient(fixture.ClientName("Cam Client")), fixture.Kind(fixture.KindPostpartum)).ID
	postpartumEnded := f.AnotherEngagement(fixture.NewClient(fixture.ClientName("Dot Client")), fixture.Kind(fixture.KindPostpartum)).ID
	setPregnancyEnded(t, f.DB, postpartumEnded, "live_birth", "2026-03-15")

	byType := map[visit.Type][]string{}
	for _, c := range typeCases() {
		engagement := f.engagementA
		var endsOn *string
		if c.endsOn == "" {
			engagement = f.engagementB
		} else {
			endsOn = &c.endsOn
		}
		if c.kind == engagementkind.Postpartum {
			engagement = postpartumOpen
			if endsOn != nil {
				engagement = postpartumEnded
			}
		}
		moment := visit.Moment{Start: c.at}
		if c.minutes > 0 {
			moment.Minutes = &c.minutes
		}
		if c.recorded != "" {
			moment.Recorded = &c.recorded
		}
		if got := visit.DeriveType(moment, c.kind, endsOn, zone); got != c.want {
			t.Fatalf("%s: DeriveType = %q, want %q", c.name, got, c.want)
		}
		id := seedScheduledVisit(t, f.DB, engagement, f.employeeDoula.ID, c.at)
		f.Exec(`UPDATE visits SET duration_minutes = NULLIF($1, 0), recorded_type = NULLIF($2, '') WHERE id = $3`, c.minutes, c.recorded, id)
		byType[c.want] = append(byType[c.want], id)
	}

	for _, visitType := range visitTypes() {
		t.Run(string(visitType), func(t *testing.T) {
			page := f.readType(visitType)
			got := visitIDs(page)
			want := byType[visitType]
			slices.Sort(got)
			slices.Sort(want)
			if !slices.Equal(got, want) {
				t.Fatalf("type=%s rows = %v, want %v", visitType, got, want)
			}
			wantVisitCount(t, page, len(want))
			for _, item := range page.Items {
				if item.Type != visitType {
					t.Errorf("visit %s: type = %q under type=%s", item.VisitID, item.Type, visitType)
				}
			}
		})
	}
}

func TestPracticeSchedule_SeveralTypesKeepAnyOfThem(t *testing.T) {
	f := newScheduleEnv(t, fixture.Owner())
	prenatal, birth, _ := seedTypedVisits(t, f)
	from, to := rfc3339Window(time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC), time.Date(2026, 4, 1, 0, 0, 0, 0, time.UTC))

	page := f.searchSchedule(visit.ScheduleListRequest{From: from, To: to, Type: "birth,prenatal"})
	got, want := visitIDs(page), []string{prenatal, birth}
	slices.Sort(got)
	slices.Sort(want)
	if !slices.Equal(got, want) {
		t.Fatalf("birth or prenatal = %v, want %v", got, want)
	}
	wantVisitCount(t, page, 2)
}

func TestPracticeSchedule_TypeNarrowsTheListBody(t *testing.T) {
	f := newScheduleEnv(t, fixture.Owner())
	_, birth, _ := seedTypedVisits(t, f)
	from, to := rfc3339Window(time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC), time.Date(2026, 4, 1, 0, 0, 0, 0, time.UTC))

	page := f.searchSchedule(visit.ScheduleListRequest{From: from, To: to, Type: string(visit.TypeBirth)})
	if got := visitIDs(page); !slices.Equal(got, []string{birth}) {
		t.Fatalf("type birth = %v, want [%s]", got, birth)
	}
	wantVisitCount(t, page, 1)
}

func TestPracticeSchedule_AContractorWithATypeStillSeesOnlyHerAttachments(t *testing.T) {
	f := newScheduleEnv(t, fixture.Doula(), fixture.Contractor())
	testdb.SeedGrantedAttachment(t, f.DB, f.engagementA, f.Staff.ID)
	_, birth, _ := seedTypedVisits(t, f)
	setPregnancyEnded(t, f.DB, f.engagementB, "live_birth", "2026-03-15")
	seedScheduledVisit(t, f.DB, f.engagementB, f.otherDoula.ID, time.Date(2026, 3, 16, 2, 0, 0, 0, time.UTC))

	page := f.readType(visit.TypeBirth)
	if got := visitIDs(page); !slices.Equal(got, []string{birth}) {
		t.Fatalf("contractor type=birth = %v, want only her own [%s]", got, birth)
	}
	wantVisitCount(t, page, 1)
}

func TestPracticeSchedule_TypeCountAgreesWithEveryRowAcrossPagesAndOrders(t *testing.T) {
	f := newScheduleEnv(t, fixture.Owner())
	setPregnancyEnded(t, f.DB, f.engagementA, "live_birth", "2020-01-01")
	f.seedOverOnePage()

	for _, order := range []string{"", latestFirst().Get(orderParameter)} {
		params := url.Values{typeParameter: {string(visit.TypePostpartum)}, "order": {order}}
		first := f.readSchedule(params)
		if !first.HasMore {
			t.Fatalf("order %q: first page hasMore = false, want a second page", order)
		}
		wantVisitCount(t, first, 32)
		if rows := f.pagedRows(params); rows != 32 {
			t.Fatalf("order %q: rows paged = %d, want the count 32", order, rows)
		}
	}
	wantVisitCount(t, f.readSchedule(url.Values{typeParameter: {string(visit.TypePrenatal)}}), 1)
}

func TestPracticeSchedule_AnUnknownTypeIsA400(t *testing.T) {
	f := newScheduleEnv(t, fixture.Owner())

	for _, value := range []string{"Birth", "antenatal", "any", "1", "birth,", "birth,antenatal"} {
		t.Run(value, func(t *testing.T) {
			body := reqtest.ExpectBody(t, http.MethodGet, f.scheduleURL(url.Values{typeParameter: {value}}), http.StatusBadRequest, f.SignedIn)
			if !strings.Contains(string(body), visit.MsgInvalidType) {
				t.Fatalf("body = %s, want %q", body, visit.MsgInvalidType)
			}
		})
	}
	if body := f.expectSearchRefused(visit.ScheduleListRequest{Type: "antenatal"}); !strings.Contains(body, visit.MsgInvalidType) {
		t.Fatalf("body = %s, want %q", body, visit.MsgInvalidType)
	}
}

func TestPracticeSchedule_AnEmptyTypeIsNoNarrowing(t *testing.T) {
	f := newScheduleEnv(t, fixture.Owner())

	wantVisitCount(t, f.readSchedule(url.Values{typeParameter: {""}}), 2)
}
