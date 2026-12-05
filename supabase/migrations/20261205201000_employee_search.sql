-- #101 "Tüm firmalar" çalışan araması (karar: open-questions 27).
--
-- Catering yöneticisi Çalışanlar ekranında firma seçmeden ad/soyad ile bütün firmalarda arar; sonuçta
-- firma adı görünür. Firma listesindeki gibi bütün çalışanlar istemciye indirilmez: arama sunucuda,
-- sonuç sınırlı (en çok 100) ve sayfalı.
--
-- Yetki: employees RLS'i ile aynı kapsam açıkça uygulanır (catering yöneticisi bütün firmalar, firma
-- yetkilisi yalnızca kendi firmaları, diğerleri hiçbir şey). security definer olmasının nedeni performans:
-- RLS altında LIKE koşulu indekse inemiyor (güvenlik bariyeri), 20 bin çalışanda arama yarım saniyeyi
-- buluyordu; indeksle milisaniye altı.
--
-- Eşleşme, giriş anahtarıyla aynı normalleştirmeyle (normalize_name: Türkçe harf ve büyük/küçük harf
-- duyarsız) başından: soyad, ad, "ad soyad" ya da "soyad ad". En az 2 karakter. LIKE joker karakterleri
-- metin olarak aranır. Anonimleştirilmiş çalışanlar (KVKK) aranamaz.

-- Başından arama için (LIKE 'x%'); varsayılan collation'da text_pattern_ops gerekir.
create index employees_last_name_key_prefix_idx on public.employees (last_name_key text_pattern_ops)
  where anonymized_at is null;
create index employees_first_name_prefix_idx on public.employees (public.normalize_name(first_name) text_pattern_ops)
  where anonymized_at is null;

-- plpgsql: kalıp her çağrıda bilindiği için (özel plan) başından arama indeksleri kullanılır. Bütün
-- eşleşme biçimleri soyadın ya da adın sorgunun ilk kelimesiyle başlamasını gerektirir; adaylar bu
-- koşulla indeksten gelir, tam koşul yalnızca onlara uygulanır.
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
