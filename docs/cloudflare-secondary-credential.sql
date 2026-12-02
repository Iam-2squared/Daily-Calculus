-- Add a second independently revocable credential without rotating the Vercel key.
ALTER TABLE daily_calculus.settings
 ADD COLUMN cloudflare_store_key_sha256 text CHECK (cloudflare_store_key_sha256 ~ '^[a-f0-9]{64}$');
DO $migration$
DECLARE
  r record; old_def text; n integer:=0;
  needle constant text := 'select s.store_key_sha256 into v_expected';
  replacement constant text := 'select case when s.cloudflare_store_key_sha256 = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_key,''UTF8'')),''hex'') then s.cloudflare_store_key_sha256 else s.store_key_sha256 end into v_expected';
  fixture text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  rejected boolean; checked jsonb;
BEGIN
  IF (SELECT count(*) FROM daily_calculus.settings WHERE singleton)<>1 THEN RAISE EXCEPTION 'Unexpected credential row count'; END IF;
  FOR r IN SELECT p.oid,p.proname FROM pg_proc p JOIN pg_namespace ns ON ns.oid=p.pronamespace
   WHERE ns.nspname='public' AND p.proname IN ('dc_store','dc_lifetime_totals') AND p.prosecdef
  LOOP
    old_def:=pg_get_functiondef(r.oid);
    IF length(old_def)-length(replace(old_def,needle,''))<>length(needle) THEN RAISE EXCEPTION 'Unexpected guard for %',r.proname; END IF;
    EXECUTE replace(old_def,needle,replacement);
    n:=n+1;
  END LOOP;
  IF n<>2 THEN RAISE EXCEPTION 'Unexpected RPC count %',n; END IF;
  IF has_table_privilege('anon','daily_calculus.settings','SELECT') OR has_table_privilege('authenticated','daily_calculus.settings','SELECT') THEN RAISE EXCEPTION 'Credential access unexpectedly exposed'; END IF;
  rejected:=false;
  BEGIN PERFORM public.dc_lifetime_totals(fixture,'[]'::jsonb); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Invalid credential accepted'; END IF;
  UPDATE daily_calculus.settings SET cloudflare_store_key_sha256=encode(sha256(convert_to(fixture,'UTF8')),'hex') WHERE singleton;
  rejected:=false;
  BEGIN PERFORM public.dc_lifetime_totals(fixture,'[]'::jsonb); EXCEPTION WHEN invalid_parameter_value THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Unexpected authenticated validation result'; END IF;
  UPDATE daily_calculus.settings SET cloudflare_store_key_sha256=NULL WHERE singleton;
  rejected:=false;
  BEGIN PERFORM public.dc_lifetime_totals(fixture,'[]'::jsonb); EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'Revoked credential accepted'; END IF;
END $migration$;
