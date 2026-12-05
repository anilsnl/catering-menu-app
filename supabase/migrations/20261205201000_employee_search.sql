-- #101 Cross-firm employee search ("All firms"; decision: open-questions 27).
--
-- On the Employees screen the catering admin can search by first/last name across all firms without
-- picking a firm first; results include the firm name. Unlike the per-firm list, employees are not
-- downloaded to the client: the search runs on the server, results are capped (max 100) and paged.
--
-- Authorization: the same scope as the employees RLS policy, applied explicitly (catering admin: all
-- firms; firm admin: own firms only; anyone else: nothing). The function is security definer for
-- performance: under RLS the LIKE predicate cannot use an index (security barrier), so a search over
-- 20k employees took ~550 ms; with the index it takes ~10 ms.
--
-- Matching uses the same normalization as the login key (normalize_name: Turkish letters and case
-- insensitive) and is a prefix match on: last name, first name, "first last" or "last first". At least
-- 2 characters. LIKE wildcards are matched literally. Anonymized employees (KVKK) are never returned.

-- Prefix search (LIKE 'x%') needs text_pattern_ops under the default collation.
create index employees_last_name_key_prefix_idx on public.employees (last_name_key text_pattern_ops)
  where anonymized_at is null;
create index employees_first_name_prefix_idx on public.employees (public.normalize_name(first_name) text_pattern_ops)
  where anonymized_at is null;

-- plpgsql: the pattern is known on every call (custom plan), so the prefix indexes are used. Every match
-- form requires the last name or the first name to start with the query's first word; candidates come
-- from the indexes on that condition and the full condition is applied only to them.
create function public.search_employees(p_query text, p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid, firm_id uuid, firm_name text, first_name text, last_name text, phone_last4 text,
  is_active boolean, anonymized_at timestamptz, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_q text := public.normalize_name(coalesce(p_query, ''));
  v_admin boolean := coalesce(app.is_catering_admin(), false);
  v_firms uuid[] := app.firm_ids();
  v_all text;
  v_first text;
begin
  if char_length(v_q) < 2 or not (v_admin or cardinality(v_firms) > 0) then
    return;
  end if;
  v_all := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  v_first := split_part(v_all, ' ', 1) || '%';
  v_all := v_all || '%';

  return query
  select e.id, e.firm_id, f.name, e.first_name, e.last_name, e.phone_last4::text,
         e.is_active, e.anonymized_at, e.created_at
  from public.employees e
  join public.firms f on f.id = e.firm_id
  cross join lateral (select public.normalize_name(e.first_name) as fn) n
  where e.anonymized_at is null
    and (v_admin or e.firm_id = any (v_firms))
    and (e.last_name_key like v_first or public.normalize_name(e.first_name) like v_first)
    and (
      e.last_name_key like v_all
      or n.fn like v_all
      or (n.fn || ' ' || e.last_name_key) like v_all
      or (e.last_name_key || ' ' || n.fn) like v_all
    )
  order by e.is_active desc, e.last_name_key, n.fn, e.id
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke execute on function public.search_employees(text, integer, integer) from public, anon;
grant execute on function public.search_employees(text, integer, integer) to authenticated, service_role;
