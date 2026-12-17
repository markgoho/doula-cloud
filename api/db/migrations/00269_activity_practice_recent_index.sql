-- +goose Up
-- #3623: the Practice's Activity feed reads newest first across every
-- subject, and now folds small edits with a correlated subquery per row.
-- With only activity_subject, Postgres reads all of a Practice's rows,
-- runs the fold's subquery on each, and sorts them before the LIMIT:
-- at 5,000 rows that plan costs past jit_above_cost and took 9.5 s, 9.4 s
-- of it JIT compilation. activity_practice_recent lets the feed walk a
-- Practice's rows already in (created_at, id) order and stop at the page.
--
-- A narrowing that matches few rows (one kind, one person) cannot stop
-- early on that walk: it reads every row to find the few, the plan is
-- costed past jit_above_cost again, and took 8.4 s at 5,000 rows, all of
-- it JIT. The other two indexes give each narrowing its own rows, in
-- order, so it reads only those.
CREATE INDEX activity_practice_recent ON activity (practice_id, created_at DESC, id DESC);
CREATE INDEX activity_practice_actor ON activity (practice_id, actor_staff_id, created_at DESC, id DESC)
    WHERE actor_staff_id IS NOT NULL;
CREATE INDEX activity_practice_action ON activity (practice_id, action, created_at DESC, id DESC);

-- +goose Down
DROP INDEX activity_practice_action;
DROP INDEX activity_practice_actor;
DROP INDEX activity_practice_recent;
