package claim

import (
	"context"
	"database/sql"
	"encoding/json/v2"
	"errors"
	"net/http"
	"slices"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/claimcharge"
	"doula-cloud/api/internal/clock"
	"doula-cloud/api/internal/payerrates"
	"doula-cloud/api/internal/staffauth"
	"doula-cloud/api/internal/superbill"
)

var errNoClaim = errors.New("claim: no such claim")

const selectLines = `
SELECT l.id, l.visit_id, l.service_date::text, l.service_id, l.procedure_code, l.modifiers, l.units, l.place_of_service, l.diagnosis_code,
       doula.id, s.id IS NULL AND NOT (doula.live AND filed.npi IS NOT NULL), COALESCE(s.name, $2),
       CASE WHEN doula.live THEN COALESCE(s.name, filed.name, '') ELSE COALESCE(l.rendering_name, s.name, '') END,
       CASE WHEN NOT doula.live THEN l.rendering_npi WHEN m.id IS NULL THEN COALESCE(s.npi, filed.npi) ELSE s.npi END,
       m.id IS NULL, COALESCE(doula.live AND filed.payer_id = l.payer_id AND filed.service_date = l.service_date, false),
       CASE WHEN doula.live AND was.rendering_staff_id <> doula.id THEN COALESCE(ws.name, $2) END,
       CASE WHEN v.status = 'draft' THEN vis.duration_minutes ELSE l.minutes END,
       l.payer_id, l.program_id,
       CASE WHEN v.status = 'draft' AND v.frequency_code <> $3 THEN COALESCE((
         SELECT p.id FROM payer_periods p WHERE p.engagement_id = c.engagement_id
            AND p.effective_from <= l.service_date AND (p.effective_to IS NULL OR p.effective_to >= l.service_date)), l.payer_period_id)
       ELSE l.payer_period_id END,
       CASE WHEN v.status = 'draft' AND v.frequency_code <> $3 AND cl.standing = 'live' THEN COALESCE(cl.address_postal_code, '') END,
       l.region, l.region_place, l.rate_cents, l.expected_cents, l.charge_cents,
       l.rate_effective_from::text, l.limits,
       CASE WHEN doula.attested THEN l.practitioner_attested_at END,
       CASE WHEN doula.attested THEN COALESCE(ab.name, $2) END,
       COALESCE(held.record_id::text, ''),
       (SELECT paid.claim_id FROM claim_visits paid WHERE paid.visit_id = l.visit_id AND paid.withdrawal = 'refused' AND held.record_id = c.id
         ORDER BY paid.id LIMIT 1),
       held.id IS NULL AND EXISTS (SELECT 1 FROM claim_visits own WHERE own.claim_id = c.id AND own.visit_id = l.visit_id AND own.withdrawal = 'refused'),
       l.in_person_exception, l.exception_stated_at, COALESCE(xb.name, $2)
  FROM claim_lines l
  JOIN claim_versions v ON v.id = l.version_id
  JOIN claims c ON c.id = v.claim_id
  LEFT JOIN engagements e ON e.id = c.engagement_id
  LEFT JOIN clients cl ON cl.id = e.client_id
  JOIN visits vis ON vis.id = l.visit_id
  CROSS JOIN LATERAL (SELECT v.status = 'draft' AND v.frequency_code <> $3 AS live) d
  CROSS JOIN LATERAL (SELECT d.live, CASE WHEN d.live THEN vis.staff_id ELSE l.rendering_staff_id END AS id,
                             l.practitioner_attested_by IS NOT NULL AND (NOT d.live OR l.practitioner_attested_by = vis.staff_id) AS attested) doula
  LEFT JOIN staff s ON s.id = doula.id AND s.deleted_at IS NULL
  LEFT JOIN practice_memberships m ON m.practice_id = l.practice_id AND m.staff_id = doula.id
 ` + lineFiledAs + `
  LEFT JOIN claim_lines was ON was.version_id = v.corrects_version_id AND was.visit_id = l.visit_id
  LEFT JOIN staff ws ON ws.id = was.rendering_staff_id AND ws.deleted_at IS NULL
  LEFT JOIN visit_billing_claims held ON held.visit_id = l.visit_id AND held.kind = 'claim'
  LEFT JOIN staff ab ON ab.id = l.practitioner_attested_by AND ab.deleted_at IS NULL
  LEFT JOIN staff xb ON xb.id = l.exception_stated_by AND xb.deleted_at IS NULL
 WHERE l.version_id = $1
 ORDER BY l.position`

func loadLines(ctx context.Context, tx *sql.Tx, versionID string) ([]Line, error) {
	rows, err := tx.QueryContext(ctx, selectLines, versionID, activity.DepartedStaffName, FrequencyVoid)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return nil, wrap(err)
	}
	defer func() { _ = rows.Close() }()
	file := payerrates.Must()
	lines := []Line{}
	for rows.Next() {
		var l Line
		var modifiers, limits []byte
		var liveZIP, exception sql.NullString
		var statedAt sql.NullTime
		var statedBy string
		if err := rows.Scan(&l.LineID, &l.VisitID, &l.ServiceDate, &l.ServiceID, &l.ProcedureCode, &modifiers, &l.Units, &l.PlaceOfService,
			&l.DiagnosisCode, &l.RenderingStaffID, &l.loginDeleted, &l.RenderingName, &l.filingName, &l.RenderingNPI, &l.RenderingHasLeft, &l.wasFiled, &l.SentUnderName, &l.Minutes, &l.PayerID, &l.programID, &l.periodID, &liveZIP, &l.Region,
			&l.RegionPlace, &l.RateCents, &l.ExpectedCents, &l.ChargeCents, &l.RateEffectiveFrom, &limits, &l.AttestedAt, &l.AttestedByName, &l.holder, &l.PaidOnClaimID, &l.IsOnSuperbill,
			&exception, &statedAt, &statedBy); err != nil {
			// coverage:ignore reason: DB scan failure, not exercised by unit tests
			return nil, wrap(err)
		}
		if err := json.Unmarshal(modifiers, &l.Modifiers); err != nil {
			// coverage:ignore reason: the column is written by this package as a JSON array
			return nil, wrap(err)
		}
		if err := json.Unmarshal(limits, &l.Limits); err != nil {
			// coverage:ignore reason: the column is written by this package as a JSON array
			return nil, wrap(err)
		}
		if payer, ok := file.Payer(l.PayerID); ok {
			l.PayerName = payer.Name
			l.AsksAttestation = asksAttestation(payer, l.ServiceID)
			if exception.Valid {
				l.Exception = &StatedException{ID: exception.String, Label: payer.ExceptionLabel(exception.String), StatedByName: statedBy, StatedAt: statedAt.Time}
			}
			if liveZIP.Valid {
				l.price(payer, payerrates.ZIP5(liveZIP.String))
			}
		}
		lines = append(lines, l)
	}
	// coverage:ignore reason: DB iteration failure, not exercised by unit tests
	return lines, wrap(rows.Err())
}

// loadView reads the version a Claim stands on, its lines and the Check of it.
func loadView(ctx context.Context, tx *sql.Tx, practiceID, claimID string) (View, error) {
	v := View{ClaimID: claimID}
	err := tx.QueryRowContext(ctx,
		`SELECT c.engagement_id, v.id, v.version, v.frequency_code, v.patient_control_number, v.status, c.created_at, v.corrects_version_id IS NOT NULL,
		        (SELECT max(version) FROM claim_versions WHERE claim_id = c.id)
		   FROM claims c JOIN claim_versions v ON v.claim_id = c.id
		  WHERE c.id = $1 AND c.practice_id = $2 AND v.version = `+standingVersion, claimID, practiceID,
	).Scan(&v.EngagementID, &v.VersionID, &v.Version, &v.FrequencyCode, &v.PatientControlNumber, &v.Status, &v.CreatedAt, &v.follows, &v.newest)
	if errors.Is(err, sql.ErrNoRows) {
		return v, errNoClaim
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, wrap(err)
	}
	if v.Lines, err = loadLines(ctx, tx, v.VersionID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, err
	}
	for i := range v.Lines {
		if l := &v.Lines[i]; l.holder != "" && l.holder != claimID {
			l.NowOnClaimID = &l.holder
		} else if l.holder == "" && !l.IsOnSuperbill && v.Status == StatusFrozen && v.FrequencyCode != FrequencyVoid {
			l.IsRemoved = true
		}
	}
	if v.Status == StatusDraft && v.FrequencyCode != FrequencyVoid {
		if err := markNextPayers(ctx, tx, practiceID, v); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return v, err
		}
		if err := fillCharges(ctx, tx, practiceID, v.Lines); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return v, err
		}
	}
	result, err := check(ctx, tx, practiceID, v)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, err
	}
	v.Problems, v.Warnings, v.EnrollmentPending = result.Problems, result.Warnings, result.EnrollmentPending
	v.Lines = result.Lines
	v.attachRules()
	if v.SpokenAnswers, err = loadSpokenAnswers(ctx, tx, practiceID, claimID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, err
	}
	if v.ReviewSteps, err = loadReviewSteps(ctx, tx, practiceID, claimID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, err
	}
	if v.RefusedWithdrawals, err = loadRefusedWithdrawals(ctx, tx, practiceID, claimID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, err
	}
	if v.Status == StatusFrozen {
		v.Problems = []Problem{}
		if err := v.attachPaid(ctx, tx); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return v, err
		}
		sub, found, err := loadSubmission(ctx, tx, v.VersionID, v.Lines)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return v, err
		}
		if found {
			v.Submission = &sub
		}
	}
	in := v.input(practiceID)
	if v.ClaimStatus, err = deriveStatus(ctx, tx, in); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, err
	}
	for i := range v.Lines {
		if change, ok := v.ClaimStatus.doulaChanges[v.Lines[i].VisitID]; ok {
			v.Lines[i].DoulaChange = &change
		}
	}
	if leaves := v.ClaimStatus.leaving; leaves.isOpen || leaves.isPaid {
		if v.Status == StatusFrozen {
			if err := markNextPayers(ctx, tx, practiceID, v); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				return v, err
			}
		}
		v.NextPayers = nextPayers(v.Lines, leaves.isPaid)
		v.Removable = removable(v.Lines, leaves.isPaid)
	}
	if v.Submission != nil && gone(in) > 0 {
		v.Submission.CanSendAgain = false
	}
	canGo := v.Status == StatusDraft || (v.Submission != nil && v.Submission.CanSendAgain)
	if canGo && len(v.Lines) > 0 && v.ClaimStatus.State != StateCannotSend {
		today, err := superbill.PracticeToday(ctx, tx, practiceID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return v, wrap(err)
		}
		payer, _ := payerrates.Must().Payer(v.Lines[0].PayerID)
		if v.Late, err = loadLate(ctx, tx, payer, in, today); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return v, err
		}
	}
	if v.Mailing, err = loadMailingQuestion(ctx, tx, v, in, canGo); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, err
	}
	if err := v.markWaiting(ctx, tx); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return v, err
	}
	if a := v.ClaimStatus.Action; a != nil && a.Code == ActionCheckStatus && len(v.Lines) > 0 {
		if payer, _ := payerrates.Must().Payer(v.Lines[0].PayerID); !takesStatusCheck(payer) {
			v.ClaimStatus.Action = nil
		}
	}
	if v.Status == StatusDraft && v.isCorrection() {
		if v.Correction, err = loadCorrection(ctx, tx, practiceID, v.VersionID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return v, err
		}
		v.Correction.PlacesOfService, v.Correction.Diagnoses = []string{}, []string{}
		v.Correction.WithdrawForDoula = v.FrequencyCode == FrequencyCorrection && withdrawsForDoula(v.Lines)
		if len(v.Lines) > 0 {
			payer, _ := payerrates.Must().Payer(v.Lines[0].PayerID)
			v.Correction.PlacesOfService = payer.PlaceCodes()
			if payer.Diagnoses != nil {
				v.Correction.Diagnoses = payer.Diagnoses.Codes()
			}
		}
	}
	return v, nil
}

func (v View) match(practiceID string) match {
	return match{practiceID: practiceID, claimID: v.ClaimID, versionID: v.VersionID, engagementID: v.EngagementID}
}

func (v View) input(practiceID string) statusInput {
	return statusInput{
		practiceID: practiceID, claimID: v.ClaimID, versionID: v.VersionID, versionStatus: v.Status, frequency: v.FrequencyCode,
		follows: v.follows, lines: v.Lines, submission: v.Submission,
	}
}

// fillCharges gives each line of a draft the Practice's charge as it stands
// now, so setting one clears the Claims waiting on it.
func fillCharges(ctx context.Context, tx *sql.Tx, practiceID string, lines []Line) error {
	card, err := claimcharge.Read(ctx, tx, practiceID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return wrap(err)
	}
	for i := range lines {
		l := &lines[i]
		l.ChargeCents = nil
		payer, _ := payerrates.Must().Payer(l.PayerID)
		service, _ := payer.Service(string(l.ServiceID))
		if unit, ok := card.For(l.ProcedureCode, service); ok {
			charge := unit * l.Units
			l.ChargeCents = &charge
		}
	}
	return nil
}

// summaryStatus is a Claim's standing for a list row, without the Check a full
// read runs, with the lines it was read from.
func summaryStatus(ctx context.Context, tx *sql.Tx, in statusInput) (Standing, []Line, error) {
	lines, err := loadLines(ctx, tx, in.versionID)
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return Standing{}, nil, err
	}
	in.lines = lines
	if in.versionStatus == StatusFrozen {
		sub, found, err := loadSubmission(ctx, tx, in.versionID, lines)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			return Standing{}, nil, err
		}
		if found {
			in.submission = &sub
		}
	}
	st, err := deriveStatus(ctx, tx, in)
	return st, lines, err
}

func writeView(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
	view, err := loadView(r.Context(), c.Tx, c.PracticeID, c.ID("claimId"))
	if errors.Is(err, errNoClaim) {
		apierr.WriteError(w, MsgClaimNotFound, http.StatusNotFound)
		return
	}
	if err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		internalError(w)
		return
	}
	if view.EngagementID != c.EngagementID {
		apierr.WriteError(w, MsgClaimNotFound, http.StatusNotFound)
		return
	}
	w.JSON(http.StatusOK, view.forReader(r.Context()))
}

// GetHandler reads one Claim with its newest version and what stands between
// it and sending.
func GetHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		if refuseRole(w, c.Reader) {
			return
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("claim", "claimId"))
}

// ListHandler lists an Engagement's Claims, newest first.
func ListHandler() apierr.Endpoint[ListResponse] {
	return staffauth.HandlerOf(func(w apierr.Reply[ListResponse], r *http.Request, c staffauth.Call) {
		if refuseRole(w, c.Reader) {
			return
		}
		rows, err := c.Tx.QueryContext(r.Context(),
			`SELECT c.id, v.version, v.status, c.created_at, v.id, v.frequency_code, v.corrects_version_id IS NOT NULL,
			        (SELECT count(*) FROM claim_lines l WHERE l.version_id = v.id)::int,
			        COALESCE((SELECT min(l.service_date) FROM claim_lines l WHERE l.version_id = v.id)::text, ''),
			        COALESCE((SELECT max(l.service_date) FROM claim_lines l WHERE l.version_id = v.id)::text, '')
			   FROM claims c JOIN claim_versions v ON v.claim_id = c.id
			  WHERE c.engagement_id = $1 AND c.practice_id = $2
			    AND v.version = `+standingVersion+`
			  ORDER BY c.created_at DESC, c.id DESC`, c.EngagementID, c.PracticeID)
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		defer func() { _ = rows.Close() }()
		items := []Summary{}
		var newest []statusInput
		for rows.Next() {
			var s Summary
			in := statusInput{practiceID: c.PracticeID}
			if err := rows.Scan(&s.ClaimID, &s.Version, &s.Status, &s.CreatedAt, &in.versionID, &in.frequency, &in.follows, &s.LineCount, &s.FirstServiceDate, &s.LastServiceDate); err != nil {
				// coverage:ignore reason: DB scan failure, not exercised by unit tests
				internalError(w)
				return
			}
			items = append(items, s)
			in.claimID, in.versionStatus = s.ClaimID, s.Status
			newest = append(newest, in)
		}
		if err := rows.Err(); err != nil {
			// coverage:ignore reason: DB iteration failure, not exercised by unit tests
			internalError(w)
			return
		}
		_ = rows.Close()
		for i := range items {
			st, lines, err := summaryStatus(r.Context(), c.Tx, newest[i])
			if err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				internalError(w)
				return
			}
			if slices.ContainsFunc(lines, func(l Line) bool { return l.ExpectedCents != nil }) && !amountsClosed(r.Context()) {
				items[i].ExpectedCents = &st.ExpectedCents
			}
			items[i].StatusState, items[i].StatusLabel, items[i].StatusSince = st.State, st.Label, st.Since
		}
		w.JSON(http.StatusOK, ListResponse{Items: items})
	}, staffauth.EngagementReach("This Engagement can't be found"))
}

// DeleteHandler deletes a Claim that has not been sent, which frees its Visits.
func DeleteHandler() apierr.Endpoint[apierr.NoBody] {
	return staffauth.HandlerOf(func(w apierr.Reply[apierr.NoBody], r *http.Request, c staffauth.Call) {
		if refuseRole(w, c.Reader) {
			return
		}
		view, err := loadView(r.Context(), c.Tx, c.PracticeID, c.ID("claimId"))
		if errors.Is(err, errNoClaim) || (err == nil && view.EngagementID != c.EngagementID) {
			apierr.WriteError(w, MsgClaimNotFound, http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		discarding := view.Status == StatusDraft && view.isCorrection()
		if view.Status != StatusDraft || (view.Version != 1 && !discarding) {
			refuse(w, MsgNotADraft)
			return
		}
		if !c.Reader.IsOwnerOrAdmin() {
			for _, l := range view.Lines {
				if l.RenderingStaffID != c.StaffID {
					apierr.WriteError(w, MsgOwnVisitsOnly, http.StatusForbidden)
					return
				}
			}
		}
		if view.ClaimStatus.AnswerWaits {
			refuse(w, MsgAnswerWaiting)
			return
		}
		if discarding {
			discardCorrection(w, r, c, view)
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(), `DELETE FROM claim_visits WHERE claim_id = $1`, view.ClaimID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(), `DELETE FROM claims WHERE id = $1`, view.ClaimID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionClaimDraftDeleted, map[string]any{diffClaimID: view.ClaimID, diffLineCount: len(view.Lines)}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("claim", "claimId"))
}

func asksAttestation(payer payerrates.Payer, service ServiceID) bool {
	return service == serviceBirth && payer.BirthAttestation != nil
}

// AttestHandler records the rendering Doula's attestation that a licensed
// practitioner attended the birth, on the birth line, with who and when. No
// one else may attest for her, and one given by the Doula the Visit has since
// moved from is replaced.
func AttestHandler() apierr.Endpoint[View] {
	return staffauth.HandlerOf(func(w apierr.Reply[View], r *http.Request, c staffauth.Call) {
		if refuseRole(w, c.Reader) {
			return
		}
		var line Line
		var status Status
		var frequency, claimEngagement string
		var attested bool
		err := c.Tx.QueryRowContext(r.Context(),
			`SELECT l.id, l.service_id, l.payer_id, vis.staff_id, COALESCE(l.practitioner_attested_by = vis.staff_id, false), v.status, v.frequency_code, c.engagement_id
			   FROM claim_lines l JOIN claim_versions v ON v.id = l.version_id JOIN claims c ON c.id = v.claim_id JOIN visits vis ON vis.id = l.visit_id
			  WHERE l.id = $1 AND c.id = $2 AND c.practice_id = $3 FOR UPDATE OF l`,
			c.ID("lineId"), c.ID("claimId"), c.PracticeID,
		).Scan(&line.LineID, &line.ServiceID, &line.PayerID, &line.RenderingStaffID, &attested, &status, &frequency, &claimEngagement)
		if errors.Is(err, sql.ErrNoRows) || (err == nil && claimEngagement != c.EngagementID) {
			apierr.WriteError(w, MsgClaimNotFound, http.StatusNotFound)
			return
		}
		if err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		payer, _ := payerrates.Must().Payer(line.PayerID)
		switch {
		case status != StatusDraft || frequency == FrequencyVoid:
			refuse(w, MsgNotADraft)
			return
		case line.ServiceID != serviceBirth:
			refuse(w, MsgNotABirthLine)
			return
		case !asksAttestation(payer, line.ServiceID):
			refuse(w, MsgNoAttestation)
			return
		case line.RenderingStaffID != c.StaffID:
			apierr.WriteError(w, MsgOnlyRenderer, http.StatusForbidden)
			return
		}
		if attested {
			writeView(w, r, c)
			return
		}
		if _, err := c.Tx.ExecContext(r.Context(),
			`UPDATE claim_lines SET practitioner_attested_by = $1, practitioner_attested_at = $2 WHERE id = $3`, c.StaffID, clock.Now(r.Context()), line.LineID); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		if err := activity.RecordOnEngagement(r.Context(), c.Tx, c.PracticeID, c.EngagementID, activity.StaffActor(c.StaffID), activity.ActionBirthAttestationRecorded, map[string]any{diffClaimID: c.ID("claimId"), diffLineID: line.LineID}); err != nil {
			// coverage:ignore reason: DB query failure, not exercised by unit tests
			internalError(w)
			return
		}
		writeView(w, r, c)
	}, staffauth.EngagementReach("This Engagement can't be found"), staffauth.PathID("claim", "claimId"), staffauth.PathID("line", "lineId"))
}
