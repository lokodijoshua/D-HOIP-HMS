# Functions and Triggers

`01-patient-registry-functions.sql` contains the controlled `dhoip.allocate_hospital_id(integer)`
function. It is owned by `dhoip_owner`, runs as a security definer with a fixed search path, and is
executable only through the `authenticated` runtime role. Later modules may add reviewed functions
and triggers here.
