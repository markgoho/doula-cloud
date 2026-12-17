-- +goose Up
-- #3623: the Practice's Activity feed reads newest first across every
-- subject, and now folds small edits with a correlated subquery per row.
-- With only activity_subject, Postgres reads all of a Practice's rows,
-- runs the fold's subquery on each, and sorts them before the LIMIT:
-- at 5,000 rows that plan costs past jit_above_cost and took 9.5 s, 9.4 s
-- of it JIT compilation. This index lets the feed walk a Practice's rows
-- already in (created_at, id) order and stop at the page, so the
-- subquery runs only on the rows the page examines.
CREATE INDEX activity_practice_recent ON activity (practice_id, created_at DESC, id DESC);

-- +goose Down
DROP INDEX activity_practice_recent;
