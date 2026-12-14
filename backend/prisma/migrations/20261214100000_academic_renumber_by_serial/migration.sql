-- Allow an explicit, admin-triggered renumbering of academic IDs (local_no) so they
-- follow the settings-screen serial. Ordinary updates still cannot change local_no;
-- only a transaction that sets `app.academic_renumber = 'on'` (SET LOCAL / set_config
-- with is_local = true) may, and it can never move a row to another institution or
-- another parent scope.
CREATE OR REPLACE FUNCTION assign_reserved_academic_no() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  parent_scope INTEGER;
  counter_kind TEXT;
  previous_number INTEGER;
  next_number BIGINT;
BEGIN
  counter_kind := TG_ARGV[0];
  IF TG_ARGV[0] <> 'division' THEN
    IF TG_ARGV[0] = 'class' THEN
      SELECT COALESCE(division_id, 0) INTO STRICT parent_scope FROM classes WHERE id = NEW.class_id;
    ELSE
      SELECT class_id INTO STRICT parent_scope FROM books WHERE id = NEW.book_id;
    END IF;
    counter_kind := counter_kind || ':' || parent_scope;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.madrasa_id <> OLD.madrasa_id THEN
      RAISE EXCEPTION 'Institution is immutable' USING ERRCODE = '23514';
    END IF;

    IF COALESCE(current_setting('app.academic_renumber', true), '') = 'on' THEN
      IF NEW.local_no IS NULL THEN
        RAISE EXCEPTION 'Local number is required' USING ERRCODE = '23514';
      END IF;
      -- Nested IF: madrasa_divisions has no local_scope_id column, and PL/pgSQL
      -- does not short-circuit field lookups inside one expression.
      IF TG_ARGV[0] <> 'division' THEN
        IF NEW.local_scope_id <> OLD.local_scope_id OR parent_scope <> OLD.local_scope_id THEN
          RAISE EXCEPTION 'Renumbering cannot move a record to another parent' USING ERRCODE = '23514';
        END IF;
      END IF;
      RETURN NEW;
    END IF;

    IF NEW.local_no IS DISTINCT FROM OLD.local_no THEN
      RAISE EXCEPTION 'Local number is managed by the database' USING ERRCODE = '23514';
    END IF;
    IF TG_ARGV[0] = 'division' THEN
      RETURN NEW;
    END IF;
    IF NEW.local_scope_id <> OLD.local_scope_id THEN
      RAISE EXCEPTION 'Local scope is managed by the database' USING ERRCODE = '23514';
    END IF;
    IF parent_scope = OLD.local_scope_id THEN
      RETURN NEW;
    END IF;
    -- A parent move consumes a new number; the old parent's number stays reserved.
    NEW.local_no := NULL;
  END IF;
  IF TG_ARGV[0] <> 'division' THEN
    NEW.local_scope_id := parent_scope;
  END IF;

  -- The counter row serializes allocations within each institution and parent.
  INSERT INTO academic_sequences (madrasa_id, kind, last_value)
  VALUES (NEW.madrasa_id, counter_kind, 0)
  ON CONFLICT (madrasa_id, kind) DO UPDATE SET last_value = academic_sequences.last_value
  RETURNING last_value INTO previous_number;

  next_number := COALESCE(NEW.local_no::BIGINT, previous_number::BIGINT + 1);
  IF next_number <= previous_number OR next_number > 2147483647 THEN
    RAISE EXCEPTION 'Academic number is reserved or exhausted' USING ERRCODE = '23514';
  END IF;
  NEW.local_no := next_number::INTEGER;
  UPDATE academic_sequences SET last_value = NEW.local_no
  WHERE madrasa_id = NEW.madrasa_id AND kind = counter_kind;
  RETURN NEW;
END $$;
