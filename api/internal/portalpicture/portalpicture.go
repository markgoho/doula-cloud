// Package portalpicture holds the rule for whose picture a Client may read
// because of a Visit (#3671, #3700): a Doula who has a scheduled Visit on the Client's own
// Engagement, past or coming, and who has not been taken off the work of one
// still to come. The picture's own route and every read that carries a
// picture's version for a Client (Messages) put this condition in their SQL,
// so no read can name a picture the route would refuse. The route also serves
// the picture of a Doula on her care today (portal.attachedDoulas, #3932).
package portalpicture

import "fmt"

// ReadableBy is a SQL boolean: whether the Client of engagementID may read
// the picture of the staff row staffID, judged at now. Each argument is a SQL
// expression or placeholder in the caller's query, such as "s.id" or "$2".
func ReadableBy(staffID, engagementID, now string) string {
	return fmt.Sprintf(
		`EXISTS (
			SELECT 1 FROM visits pv
			 WHERE pv.engagement_id = %[2]s AND pv.staff_id = %[1]s AND pv.scheduled_at IS NOT NULL
			   AND NOT (pv.scheduled_at > %[3]s AND client_portal_holder_left_engagement(pv.engagement_id, pv.staff_id)))`,
		staffID, engagementID, now)
}
