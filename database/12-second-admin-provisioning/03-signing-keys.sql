-- D-HOIP provisioning and staff-write signing keys.
--
-- STATE-CHANGING. Run only in the approved owner-capable session.
-- Generate each 32-byte key outside this repository (for example: openssl rand -hex 32),
-- place the key IDs and values in a protected CSV file, and store them in the
-- approved secret store. The CSV columns are key_id,purpose,key_hex and the
-- file is read with \copy so key material is not sent as SQL literals.
-- Never place key material in this file, the repository, logs, or screenshots.
--
-- The attestation key is shared with the issuer CLI. The PII key is database-only.
-- The staff-write key is shared with the application runtime server only.
-- Re-running with an existing key ID is accepted only when purpose, material and
-- active state match; any conflict fails closed without overwriting the key.
--
-- Place the protected CSV at `signing-keys.csv` in the current working directory, then run this file. Do not pass
-- key material on the command line or in history.

\set ON_ERROR_STOP on

SET ROLE dhoip_owner;

DO $$
BEGIN
  IF current_user <> 'dhoip_owner' THEN
    RAISE EXCEPTION 'This script requires SET ROLE dhoip_owner.';
  END IF;
END;
$$;

create temp table dhoip_signing_key_input (
  key_id uuid not null,
  purpose text not null,
  key_hex text not null
);

\copy dhoip_signing_key_input (key_id, purpose, key_hex) from 'signing-keys.csv' with (format csv, header true)

select dhoip.ensure_signing_key(key_id, purpose, key_hex)
from dhoip_signing_key_input;

drop table dhoip_signing_key_input;

select key_id, purpose, active, created_at
from dhoip.signing_keys
order by purpose, created_at;

RESET ROLE;
