-- +goose Up
-- A covered Practice's Deletion erases its records of care (#4696, ADR-0031).
-- Every other Practice keeps them, locked, so practicedeletion's finalize
-- calls this for a covered one only. app_runtime may not delete most of these
-- rows, or change an Activity row at all, so the act is one door, open only
-- while the Practice the session is inside is pending deletion.
--
-- What stays is what the Credit ledger, the Invoices and the audit trail hang
-- on: an Engagement, a Contract, an Invoice and a Payment, with their amounts,
-- dates and states and no words. DataTables in internal/client answers for
-- every table, and its test runs this against all of them.

-- first_due_date is written by this trigger alone, so the trigger has to be
-- the one that lets it go.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION engagements_keep_history() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.ever_completed := NEW.status = 'completed';
        NEW.first_due_date := NEW.due_date;
        RETURN NEW;
    END IF;
    NEW.ever_completed := OLD.ever_completed OR NEW.status = 'completed';
    IF coalesce(current_setting('app.erasing_records_of_care', true), '') = 'on' THEN
        NEW.first_due_date := NULL;
        RETURN NEW;
    END IF;
    NEW.first_due_date := COALESCE(OLD.first_due_date, NEW.due_date);
    IF NEW.due_date IS DISTINCT FROM OLD.due_date
       AND abs(NEW.due_date - NEW.first_due_date) > 56
       AND coalesce(current_setting('app.allow_due_date_override', true), '') <> 'on' THEN
        RAISE EXCEPTION 'a due date stays within 56 days of the first one; only an Owner or Admin may override it';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION erase_records_of_care() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = public, pg_temp
AS $$
DECLARE
    v_practice    uuid := NULLIF(current_setting('app.current_practice_id', true), '')::uuid;
    v_engagements uuid[];
BEGIN
    IF v_practice IS NULL
       OR NOT EXISTS (SELECT 1 FROM practices WHERE id = v_practice AND standing = 'pending_deletion') THEN
        RAISE EXCEPTION 'erase_records_of_care: the session is not inside a Practice pending deletion';
    END IF;
    v_engagements := ARRAY(SELECT id FROM engagements WHERE practice_id = v_practice);

    -- A Claim and a Superbill take their versions, lines, answers and
    -- payments with them. They go before the Visits: a frozen line refuses
    -- to be deleted while its version stands.
    DELETE FROM claims WHERE practice_id = v_practice;
    DELETE FROM claim_files WHERE practice_id = v_practice;
    DELETE FROM superbills WHERE practice_id = v_practice;
    UPDATE payer_periods SET confirmed_by_check_id = NULL WHERE practice_id = v_practice AND confirmed_by_check_id IS NOT NULL;
    DELETE FROM eligibility_checks WHERE practice_id = v_practice;
    DELETE FROM payer_periods WHERE practice_id = v_practice;
    DELETE FROM written_recommendations WHERE practice_id = v_practice;
    DELETE FROM telehealth_consents WHERE practice_id = v_practice;

    DELETE FROM visit_request_notice_outbox WHERE practice_id = v_practice;
    DELETE FROM visit_requests WHERE practice_id = v_practice;
    DELETE FROM visit_list_items WHERE practice_id = v_practice;
    DELETE FROM invoice_visit_hours WHERE practice_id = v_practice;
    DELETE FROM visits WHERE engagement_id = ANY (v_engagements);
    DELETE FROM engagement_handoff_notes WHERE practice_id = v_practice;
    DELETE FROM plan_instances WHERE engagement_id = ANY (v_engagements);
    DELETE FROM messages WHERE engagement_id = ANY (v_engagements);
    DELETE FROM notification_preferences WHERE engagement_id = ANY (v_engagements);

    DELETE FROM engagement_offer_outbox WHERE offer_id IN (SELECT id FROM engagement_offers WHERE engagement_id = ANY (v_engagements));
    DELETE FROM doula_pick_notice_outbox WHERE practice_id = v_practice;
    UPDATE family_picks SET picked_offer_id = NULL WHERE engagement_id = ANY (v_engagements) AND picked_offer_id IS NOT NULL;
    DELETE FROM engagement_offers WHERE engagement_id = ANY (v_engagements);
    DELETE FROM family_picks WHERE engagement_id = ANY (v_engagements);
    DELETE FROM coverage_gap_outbox WHERE practice_id = v_practice;
    DELETE FROM engagement_coverage_gaps WHERE engagement_id = ANY (v_engagements);
    DELETE FROM cant_do_requests WHERE practice_id = v_practice;
    DELETE FROM attachment_fee_payments WHERE practice_id = v_practice;
    DELETE FROM on_call_stretches WHERE practice_id = v_practice;
    DELETE FROM engagement_attachments WHERE engagement_id = ANY (v_engagements);

    DELETE FROM engagement_request_outbox WHERE request_id IN (SELECT id FROM engagement_requests WHERE practice_id = v_practice);
    DELETE FROM engagement_requests WHERE practice_id = v_practice;
    DELETE FROM client_drafts WHERE practice_id = v_practice;
    DELETE FROM consultation_request_outbox WHERE request_id IN (SELECT id FROM consultation_requests WHERE practice_id = v_practice);
    DELETE FROM consultation_requests WHERE practice_id = v_practice;

    -- A signed PDF, and a Message's file above, is deleted from storage by
    -- the sweep of files no row names.
    DELETE FROM contract_added_hours WHERE practice_id = v_practice;
    DELETE FROM contract_void_requests WHERE practice_id = v_practice;
    UPDATE contracts
       SET prose = '', merge_field_values = '{}', signer_full_name = NULL, signer_ip = NULL, signed_pdf_object_path = NULL
     WHERE engagement_id = ANY (v_engagements);

    -- A finished Engagement must have an outcome, so it is left as not known.
    PERFORM set_config('app.erasing_records_of_care', 'on', true), set_config('app.allow_outcome_correction', 'on', true);
    UPDATE engagements
       SET due_date = NULL, ending_note = NULL, pregnancy_ended_on = NULL, babies = 1, babies_born_alive = NULL,
           birth_outcome = CASE WHEN birth_outcome IS NOT NULL THEN 'unknown'::birth_outcome END
     WHERE id = ANY (v_engagements);
    PERFORM set_config('app.erasing_records_of_care', '', true), set_config('app.allow_outcome_correction', '', true);

    -- Who did what, and when, stays. What it was done with goes, except from
    -- the two entries that describe an Erasure and hold only counts.
    UPDATE activity SET diff = '{}'
     WHERE practice_id = v_practice
       AND subject_kind IN ('client', 'engagement', 'consultation_request')
       AND action NOT IN ('erased', 'erasure_finished');
END
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION erase_records_of_care() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION erase_records_of_care() TO app_runtime;

-- +goose Down
DROP FUNCTION erase_records_of_care();

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION engagements_keep_history() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.ever_completed := NEW.status = 'completed';
        NEW.first_due_date := NEW.due_date;
        RETURN NEW;
    END IF;
    NEW.ever_completed := OLD.ever_completed OR NEW.status = 'completed';
    NEW.first_due_date := COALESCE(OLD.first_due_date, NEW.due_date);
    IF NEW.due_date IS DISTINCT FROM OLD.due_date
       AND abs(NEW.due_date - NEW.first_due_date) > 56
       AND coalesce(current_setting('app.allow_due_date_override', true), '') <> 'on' THEN
        RAISE EXCEPTION 'a due date stays within 56 days of the first one; only an Owner or Admin may override it';
    END IF;
    RETURN NEW;
END;
$$;
-- +goose StatementEnd
