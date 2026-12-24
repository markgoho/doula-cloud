-- +goose Up
-- #4549: a Message from the Client's side notifies the Doulas on the
-- Engagement (a granted Attachment and a Membership at its Practice), and
-- the Practice's Owners and Admins only where there is no such Doula.
-- The Client branch is 00067's, unchanged.
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION push_subscriptions_for_message_recipient(p_engagement_id uuid, p_recipient_type actor_type)
RETURNS TABLE (endpoint text, p256dh_key text, auth_key text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT ps.endpoint, ps.p256dh_key, ps.auth_key
    FROM push_subscriptions ps
    WHERE p_recipient_type = 'client'
      AND ps.owner_type = 'client'
      AND EXISTS (
          SELECT 1 FROM engagements e
          WHERE e.id = p_engagement_id AND e.client_id = ps.owner_id
      )
      AND NOT EXISTS (
          SELECT 1 FROM engagements e
          JOIN client_portal_users cpu ON cpu.client_id = e.client_id
          JOIN notification_preferences np
            ON np.identity_uid = cpu.identity_uid
           AND np.engagement_id = e.id
           AND np.channel = 'push'
           AND np.muted = true
          WHERE e.id = p_engagement_id
      )
    UNION ALL
    SELECT ps.endpoint, ps.p256dh_key, ps.auth_key
    FROM push_subscriptions ps
    WHERE p_recipient_type = 'staff'
      AND ps.owner_type = 'staff'
      AND ps.owner_id IN (
          WITH members AS (
              SELECT pm.staff_id, pm.roles,
                     EXISTS (
                         SELECT 1 FROM engagement_attachments ea
                         WHERE ea.engagement_id = e.id
                           AND ea.staff_id = pm.staff_id
                           AND ea.state = 'granted'
                     ) AS is_on_it
              FROM engagements e
              JOIN practice_memberships pm ON pm.practice_id = e.practice_id
              WHERE e.id = p_engagement_id
          )
          SELECT m.staff_id FROM members m
          WHERE m.is_on_it
             OR (m.roles && ARRAY['owner', 'admin']::practice_role[]
                 AND NOT EXISTS (SELECT 1 FROM members o WHERE o.is_on_it))
      )
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION push_subscriptions_for_message_recipient(uuid, actor_type) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION push_subscriptions_for_message_recipient(uuid, actor_type) TO app_runtime;

-- +goose Down
-- +goose StatementBegin
CREATE OR REPLACE FUNCTION push_subscriptions_for_message_recipient(p_engagement_id uuid, p_recipient_type actor_type)
RETURNS TABLE (endpoint text, p256dh_key text, auth_key text)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT ps.endpoint, ps.p256dh_key, ps.auth_key
    FROM push_subscriptions ps
    WHERE p_recipient_type = 'client'
      AND ps.owner_type = 'client'
      AND EXISTS (
          SELECT 1 FROM engagements e
          WHERE e.id = p_engagement_id AND e.client_id = ps.owner_id
      )
      AND NOT EXISTS (
          SELECT 1 FROM engagements e
          JOIN client_portal_users cpu ON cpu.client_id = e.client_id
          JOIN notification_preferences np
            ON np.identity_uid = cpu.identity_uid
           AND np.engagement_id = e.id
           AND np.channel = 'push'
           AND np.muted = true
          WHERE e.id = p_engagement_id
      )
    UNION ALL
    SELECT ps.endpoint, ps.p256dh_key, ps.auth_key
    FROM push_subscriptions ps
    WHERE p_recipient_type = 'staff'
      AND ps.owner_type = 'staff'
      AND EXISTS (
          SELECT 1 FROM engagements e
          JOIN practice_memberships pm ON pm.practice_id = e.practice_id
          WHERE e.id = p_engagement_id AND pm.staff_id = ps.owner_id
      )
$$;
-- +goose StatementEnd

REVOKE EXECUTE ON FUNCTION push_subscriptions_for_message_recipient(uuid, actor_type) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION push_subscriptions_for_message_recipient(uuid, actor_type) TO app_runtime;
