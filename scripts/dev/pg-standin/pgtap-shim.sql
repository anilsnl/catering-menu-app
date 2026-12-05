-- Minimal pgTAP stand-in for environments without Docker: records results in extensions._tap and raises a
-- NOTICE "not ok" on failure. Covers plan, ok, is, isnt, results_eq, throws_ok, lives_ok, is_empty, isnt_empty
-- and finish; has_column, col_not_null and set_eq are missing (tests that use them only run in CI).
create table if not exists extensions._tap (n serial, ok boolean, descr text);
grant all on extensions._tap, extensions._tap_n_seq to public;
create or replace function extensions.plan(int) returns text language sql as $$ select '1..' || $1 $$;
create or replace function extensions._rec(b boolean, d text, extra text default '') returns text language plpgsql as $$
begin insert into extensions._tap(ok, descr) values (coalesce(b,false), d); if not coalesce(b,false) then raise notice 'not ok: % %', d, extra; end if; return case when b then 'ok ' else 'not ok ' end || d; end $$;
create or replace function extensions.ok(boolean, text) returns text language sql as $$ select extensions._rec($1, $2) $$;
create or replace function extensions."is"(anyelement, anyelement, text) returns text language sql as $$ select extensions._rec($1 is not distinct from $2, $3, format('got %s want %s', $1, $2)) $$;
create or replace function extensions.throws_ok(q text, code text, msg text, d text) returns text language plpgsql as $$
declare st text; m text; begin execute q; return extensions._rec(false, d, 'no exception');
exception when others then get stacked diagnostics st = returned_sqlstate, m = message_text;
return extensions._rec(st = code and (msg is null or m = msg), d, format('got %s %s', st, m)); end $$;
create or replace function extensions.lives_ok(q text, d text) returns text language plpgsql as $$
declare m text; begin execute q; return extensions._rec(true, d);
exception when others then get stacked diagnostics m = message_text; return extensions._rec(false, d, m); end $$;
create or replace function extensions.results_eq(a text, b text, d text) returns text language plpgsql as $$
declare x text; y text; begin execute format('select string_agg(t::text, %L) from (%s) t', ';', a) into x; execute format('select string_agg(t::text, %L) from (%s) t', ';', b) into y;
return extensions._rec(x is not distinct from y, d, format('got %s want %s', x, y)); end $$;
create or replace function extensions.finish() returns text language sql as $$ select format('%s tests, %s failed', count(*), count(*) filter (where not ok)) from extensions._tap $$;
grant execute on all functions in schema extensions to public;
create or replace function extensions.is_empty(q text, d text) returns text language plpgsql as $$
declare c int; begin execute format('select count(*) from (%s) t', q) into c; return extensions._rec(c = 0, d, format('rows %s', c)); end $$;
create or replace function extensions.isnt_empty(q text, d text) returns text language plpgsql as $$
declare c int; begin execute format('select count(*) from (%s) t', q) into c; return extensions._rec(c > 0, d, 'empty'); end $$;
create or replace function extensions.isnt(anyelement, anyelement, text) returns text language sql as $$ select extensions._rec($1 is distinct from $2, $3) $$;
create or replace function extensions.throws_ok(q text, code text, d text) returns text language plpgsql as $$
declare st text; begin execute q; return extensions._rec(false, d, 'no exception');
exception when others then get stacked diagnostics st = returned_sqlstate; return extensions._rec(st = code, d, st); end $$;
grant execute on all functions in schema extensions to public;
