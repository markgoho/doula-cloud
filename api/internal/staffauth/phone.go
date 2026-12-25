package staffauth

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strings"

	"doula-cloud/api/internal/activity"
	"doula-cloud/api/internal/apierr"
	"doula-cloud/api/internal/contact"
	"doula-cloud/api/internal/dbtx"
)

const fieldPhone = "phone"

// UpdatePhoneRequest is the whole body of a save. An empty number clears
// what was stored.
type UpdatePhoneRequest struct {
	Phone string `json:"phone"`
}

// PhoneResponse is what a save returns: the stored number, in E.164 and
// empty where nothing is stored.
type PhoneResponse struct {
	Phone string `json:"phone"`
}

// UpdatePhoneHandler lets a Staff member enter, change and clear their own
// phone number (#2937). Self-only by shape, like the name and the picture:
// the route sits outside any Practice and carries no staff id.
//
// A change is one Activity entry on each of the person's Memberships, in the
// same transaction. The entry says that the number changed and never holds it.
// Saving what is already stored records nothing.
func UpdatePhoneHandler(db *sql.DB) apierr.Endpoint[PhoneResponse] {
	return apierr.Bind[PhoneResponse](selfHandler(db, func(w http.ResponseWriter, r *http.Request, tx *sql.Tx, self selfStaff) {
		var req UpdatePhoneRequest
		if !apierr.DecodeJSON(w, r, &req) {
			return
		}
		phone := strings.TrimSpace(req.Phone)
		if phone != "" {
			if !contact.Phone(phone) {
				apierr.WriteFieldError(w, http.StatusBadRequest, apierr.CodeInvalidArgument, fieldPhone, MsgPhoneMalformed)
				return
			}
			phone = contact.NormalizePhone(phone)
		}

		if phone != self.Phone {
			if err := savePhone(r.Context(), tx, self, phone); err != nil {
				// coverage:ignore reason: DB query failure, not exercised by unit tests
				apierr.WriteError(w, apierr.MsgInternalError, http.StatusInternalServerError)
				return
			}
		}
		if !dbtx.Commit(w, tx) {
			// coverage:ignore reason: the helper already wrote the failure response; reached only on a DB failure or a missing Middleware value, not exercised by unit tests
			return
		}
		apierr.WriteJSON(w, http.StatusOK, PhoneResponse{Phone: phone})
	}))
}

func savePhone(ctx context.Context, tx *sql.Tx, self selfStaff, phone string) error {
	action := activity.ActionPhoneChanged
	switch {
	case self.Phone == "":
		action = activity.ActionPhoneAdded
	case phone == "":
		action = activity.ActionPhoneRemoved
	}
	if _, err := tx.ExecContext(ctx, `UPDATE staff SET phone = NULLIF($1, '') WHERE id = $2`, phone, self.ID); err != nil {
		// coverage:ignore reason: DB query failure, not exercised by unit tests
		return fmt.Errorf("staffauth: save phone: %w", err)
	}
	return recordOwnChange(ctx, tx, self.ID, action)
}
