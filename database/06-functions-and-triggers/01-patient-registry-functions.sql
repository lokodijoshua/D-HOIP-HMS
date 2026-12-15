-- D-HOIP patient registry functions
-- STATE-CHANGING. Run while acting as dhoip_owner after tables and indexes exist.

CREATE OR REPLACE FUNCTION "dhoip"."allocate_hospital_id"(alloc_year integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = dhoip, pg_temp
AS $$
DECLARE
  next_value integer;
BEGIN
  IF alloc_year < 1000 OR alloc_year > 9999 THEN
    RAISE EXCEPTION 'Hospital ID year is outside the supported range.';
  END IF;

  INSERT INTO dhoip.hospital_id_sequences (year, last_value)
  VALUES (alloc_year, 0)
  ON CONFLICT (year) DO NOTHING;

  SELECT last_value + 1
  INTO next_value
  FROM dhoip.hospital_id_sequences
  WHERE year = alloc_year
  FOR UPDATE;

  IF next_value > 999999 THEN
    RAISE EXCEPTION 'Hospital ID sequence is exhausted for the year.';
  END IF;

  UPDATE dhoip.hospital_id_sequences
  SET last_value = next_value, updated_at = now()
  WHERE year = alloc_year;

  RETURN format('D2C-%s-%s', alloc_year, lpad(next_value::text, 6, '0'));
END;
$$;

REVOKE ALL ON FUNCTION "dhoip"."allocate_hospital_id"(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION "dhoip"."allocate_hospital_id"(integer) TO authenticated;
