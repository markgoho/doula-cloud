-- +goose Up
-- A Practice's slug moves from practice_websites to practices (#3173,
-- ADR-0070). The request link needs one slug per Practice whichever
-- website answer she gave, and a Practice that never answered has no
-- practice_websites row to hold one. Two slug columns could not share
-- one unique index, so the slug has one home.
--
-- The slug is still assigned once and never recomputed (00046): Stripe
-- holds doula.cloud/p/<slug> under an ongoing review (#382). What was a
-- convention of the publish handler is now a rule of the table.
-- ---------------------------------------------------------------------

ALTER TABLE practices ADD COLUMN slug text;

COMMENT ON COLUMN practices.slug IS
    'The path segment of doula.cloud/p/<slug>. NULL until the Practice first publishes a hosted page. Set once and never changed or cleared: Stripe holds the URL and its review is ongoing (#382).';

ALTER TABLE practices ADD CONSTRAINT practices_slug_key UNIQUE (slug);

UPDATE practices p
   SET slug = w.slug
  FROM practice_websites w
 WHERE w.practice_id = p.id
   AND w.slug IS NOT NULL;

-- Set once. NULL to a value is the mint; any other change to the column
-- is refused, for every role, so a bug cannot move a URL Stripe holds.
-- +goose StatementBegin
CREATE FUNCTION practices_slug_set_once() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'a Practice''s slug is set once and cannot be changed or cleared'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'practices_slug_set_once';
END
$$;
-- +goose StatementEnd

CREATE TRIGGER practices_slug_set_once
    BEFORE UPDATE OF slug ON practices
    FOR EACH ROW
    WHEN (OLD.slug IS NOT NULL AND NEW.slug IS DISTINCT FROM OLD.slug)
    EXECUTE FUNCTION practices_slug_set_once();

-- A hosted row without a slug is a page with no address. 00046 held that
-- with a CHECK; the slug is on another table now, which a CHECK cannot
-- read, so a trigger holds it. One-directional as before: a Practice
-- that switches to her own website keeps her slug, and a Practice's slug
-- cannot be cleared, so a hosted row never loses it afterward.
-- +goose StatementBegin
CREATE FUNCTION practice_websites_hosted_slug_present() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM practices WHERE id = NEW.practice_id AND slug IS NOT NULL) THEN
        RAISE EXCEPTION 'a hosted Practice page needs the Practice to have a slug'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'practice_websites_hosted_slug_present';
    END IF;
    RETURN NEW;
END
$$;
-- +goose StatementEnd

ALTER TABLE practice_websites DROP CONSTRAINT practice_websites_hosted_slug_present;
DROP INDEX practice_websites_slug_key;
ALTER TABLE practice_websites DROP COLUMN slug;

CREATE TRIGGER practice_websites_hosted_slug_present
    BEFORE INSERT OR UPDATE OF mode, practice_id ON practice_websites
    FOR EACH ROW
    WHEN (NEW.mode = 'hosted')
    EXECUTE FUNCTION practice_websites_hosted_slug_present();

-- The page probe reads the slug under the site worker door (00049), and
-- the slug is on practices now. Its own policy, so the door reads one
-- table it never read before and still writes nothing there.
-- +goose StatementBegin
CREATE POLICY practices_site_worker ON practices
    FOR SELECT
    USING (current_setting('app.site_worker_trusted', true) = 'true');
-- +goose StatementEnd

-- +goose Down
DROP POLICY practices_site_worker ON practices;
DROP TRIGGER practice_websites_hosted_slug_present ON practice_websites;
ALTER TABLE practice_websites ADD COLUMN slug text;
UPDATE practice_websites w
   SET slug = p.slug
  FROM practices p
 WHERE p.id = w.practice_id;
CREATE UNIQUE INDEX practice_websites_slug_key ON practice_websites (slug);
ALTER TABLE practice_websites ADD CONSTRAINT practice_websites_hosted_slug_present
    CHECK (mode <> 'hosted' OR slug IS NOT NULL);
DROP FUNCTION practice_websites_hosted_slug_present();
DROP TRIGGER practices_slug_set_once ON practices;
DROP FUNCTION practices_slug_set_once();
ALTER TABLE practices DROP CONSTRAINT practices_slug_key;
ALTER TABLE practices DROP COLUMN slug;
