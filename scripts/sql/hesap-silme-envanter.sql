-- ==========================================================================
-- HESAP SİLME ENVANTERİ — SALT OKUMA (hiçbir şeyi değiştirmez) · M491, 2026-10-11
-- ==========================================================================
-- Supabase › SQL Editor'de çalıştırın. Silmeden ÖNCE ve SONRA aynı sorgu → sonuçları karşılaştırın.
-- Şema dosyalarına değil CANLI kataloğa bakar (dosyalar ile canlı arasında kayma görülmüştü, S22).
--
-- Bölümler:
--   0  Kullanıcı satırı — SİLMEDEN ÖNCE username'in «Test Kullanıcısı» olduğunu GÖZLE doğrulayın.
--   1  users'a doğrudan bağlı her tablo/kolon + silinince ne olur (CASCADE/SET NULL/RESTRICT)
--   2  Dolaylı: bu kişinin içeriğine bağlı başkalarının satırları (beğeni/yorum vb.)
--   3  FK'SIZ «kullanıcıya benzeyen» kolonlar — silmede GERİDE KALABİLECEK veri
--   4  Depolama (storage.objects) içinde kimliği geçen dosyalar
--   5  Başkasının gönderisindeki sayaçlar
--   6  Dondurulmuş Akış
--   7  Listeler, içe alma ve moderasyon bağları
--   8  Silmeden önce bulunan liste kimlikleri. Bunları sonraki koşuda aşağıdaki liste_idleri dizisine girin.
--
-- Kimlik tek yerde: aşağıdaki uuid (Test Kullanıcısı, Google-only).
-- ==========================================================================
with u as (
  select 'dee49a99-2799-415d-be03-ebce6a5c3153'::uuid as id,
         array[]::uuid[] as liste_idleri
),
liste_hedefleri as (
  select id::text as id from public.kaymak_lists where user_id = (select id from u)
  union
  select unnest(liste_idleri)::text from u
  union
  select hedef_id from public.moderasyon_vakalari
  where hedef_tip = 'liste' and hedef_user_id = (select id from u)
),
liste_vakalari as (
  select id from public.moderasyon_vakalari
  where hedef_tip = 'liste' and hedef_id in (select id from liste_hedefleri)
),
fk as (
  select c.conrelid as relid, format('%I.%I', n.nspname, t.relname) as tablo,
         a.attname::text as kolon,
         case c.confdeltype
           when 'c' then 'CASCADE (silinir)'
           when 'n' then 'SET NULL (kalir, anonim)'
           when 'd' then 'SET DEFAULT'
           when 'r' then 'RESTRICT (SILMEYI ENGELLER)'
           else 'NO ACTION (SILMEYI ENGELLER)'
         end as silinince
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
  where c.contype = 'f' and c.confrelid = 'public.users'::regclass
),
sayim as (
  select tablo, kolon, silinince,
         (xpath('/row/n/text()', query_to_xml(
            format('select count(*) as n from %s where %I = %L::uuid', tablo, kolon, (select id from u)),
            false, true, '')))[1]::text::int as satir
  from fk
)
select '0-KULLANICI' as bolum, 'users' as tablo,
       coalesce(x.j->>'username', '?') as kolon,
       'trakt_slug=' || coalesce(x.j->>'trakt_slug', 'YOK') || ' · google=' ||
         case when x.j->>'google_sub' is null then 'YOK' else 'VAR' end ||
         ' · olusturma=' || coalesce(x.j->>'created_at', '?') as silinince,
       1 as satir
from (select to_jsonb(us) as j from public.users us where us.id = (select id from u)) x

union all
select '1-DOGRUDAN', tablo, kolon, silinince, satir from sayim

union all
-- 2) Dolaylı: users'a bağlı bir tabloya (ör. feed_posts) FK ile bağlı çocuk tablolar,
--    YALNIZ bu kişinin satırlarına işaret edenler (başkasının beğenisi/yorumu bu kişinin gönderisinde).
select '2-DOLAYLI', format('%I.%I', cn.nspname, ct.relname),
       format('%I -> %I.%I.%I (hesap: %s)', a.attname, pn.nspname, pt.relname, pa.attname,
              string_agg(distinct quote_ident(f.kolon), ', ' order by quote_ident(f.kolon))),
       case c.confdeltype when 'c' then 'CASCADE (silinir)' when 'n' then 'SET NULL (kalir, anonim)'
            when 'r' then 'RESTRICT (SILMEYI ENGELLER)' else 'NO ACTION (SILMEYI ENGELLER)' end,
       (xpath('/row/n/text()', query_to_xml(
          format('select count(*) as n from %I.%I where %I in (select %I from %I.%I where %s)',
                 cn.nspname, ct.relname, a.attname, pa.attname, pn.nspname, pt.relname,
                 string_agg(distinct format('%I = %L::uuid', f.kolon, (select id from u)), ' or ')),
          false, true, '')))[1]::text::int
from pg_constraint c
join pg_class ct on ct.oid = c.conrelid
join pg_namespace cn on cn.oid = ct.relnamespace
join pg_class pt on pt.oid = c.confrelid
join pg_namespace pn on pn.oid = pt.relnamespace
join pg_attribute a  on a.attrelid  = c.conrelid  and a.attnum  = c.conkey[1]
join pg_attribute pa on pa.attrelid = c.confrelid and pa.attnum = c.confkey[1]
join fk f on f.relid = c.confrelid
where c.contype = 'f' and c.confrelid <> 'public.users'::regclass
group by cn.nspname, ct.relname, pn.nspname, pt.relname, a.attname, pa.attname, c.confdeltype

union all
-- 3) FK'sız ama adı kullanıcıya benzeyen kolonlar (uuid/metin) — silmede GERİDE kalabilir.
select '3-FK YOK (geride kalabilir)', format('%I.%I', col.table_schema, col.table_name), col.column_name::text, 'FK YOK',
       (xpath('/row/n/text()', query_to_xml(
          format('select count(*) as n from %I.%I where %I::text = %L',
                 col.table_schema, col.table_name, col.column_name, (select id from u)::text),
          false, true, '')))[1]::text::int
from information_schema.columns col
join information_schema.tables t on t.table_schema = col.table_schema and t.table_name = col.table_name and t.table_type = 'BASE TABLE'
where col.table_schema in ('public', 'liste_ic', 'gizli')
  and col.data_type in ('uuid', 'text', 'character varying')
  and col.column_name ~ '(^|_)(user|actor|author|owner|requester|target|blocker|blocked|follower|following|reporter|recipient|sender|kullanici|aktor|hedef|sahip|yapan|kapatan)(_id|_user_id)?$'
  and (col.table_schema, col.table_name) <> ('public', 'users')
  and not exists (
    select 1 from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.contype = 'f' and c.conrelid = to_regclass(format('%I.%I', col.table_schema, col.table_name))
      and a.attname = col.column_name
  )

union all
-- 5) BAŞKALARININ gönderilerinde bu kişinin izi: o gönderilerin sayaçları silmeden sonra düşmeli.
--    (satir = gönderinin şu anki like_count + comment_count toplamı; kolon = gönderi id + sahibi)
select '5-BASKASININ GONDERISI (sayac kontrol)', 'feed_posts',
       fa.id::text || ' · sahibi=' || coalesce(ow.username, '?'),
       'begeni=' || fa.like_count || ' yorum=' || fa.comment_count,
       fa.like_count + fa.comment_count
from public.feed_posts fa
left join public.users ow on ow.id = fa.user_id
where fa.user_id <> (select id from u)
  and (exists (select 1 from public.feed_activity_likes l where l.activity_id = fa.id and l.user_id = (select id from u))
    or exists (select 1 from public.comments cm where cm.activity_id = fa.id and cm.user_id = (select id from u)))

union all
-- 4) Depolama: dosya adında kimlik geçen nesneler (avatar yükleme vb.)
select '4-DEPOLAMA', 'storage.objects', 'name ~ uuid', '-',
       (select count(*)::int from storage.objects o where o.name ilike '%' || (select id from u)::text || '%')

union all
-- 6) Akış göçünde dondurulan eski kayıtlar, etkin gönderi sayaçlarından ayrı.
select '6-DONDURULMUS AKIS', 'gizli.feed_activities_eski', 'user_id', 'arşiv',
       -- Kesişten 14 gün sonra _TASLAK_akis_eski_kopya_temizle.sql bu tabloyu kaldırır (AÇIK-17); yoksa 0.
       (select case when to_regclass('gizli.feed_activities_eski') is null then 0 else
          (xpath('/row/n/text()', query_to_xml(format(
            'select count(*) as n from gizli.feed_activities_eski where user_id = %L', (select id from u)),
            false, true, '')))[1]::text::int end)
union all
select '6-DONDURULMUS AKIS', 'gizli.deleted_feed_activities_eski', 'user_id', 'arşiv',
       (select count(*)::int from gizli.deleted_feed_activities_eski where user_id = (select id from u))

union all
select '7-LISTE', sayac.tablo, sayac.kolon, 'hesaba bağlı', sayac.satir
from (values
  ('public.kaymak_lists', 'user_id',
   (select count(*)::int from public.kaymak_lists where user_id = (select id from u))),
  ('public.kaymak_list_items', 'list_id',
   (select count(*)::int from public.kaymak_list_items where list_id::text in (select id from liste_hedefleri))),
  ('liste_ic.iceal_durum', 'user_id',
   (select count(*)::int from liste_ic.iceal_durum where user_id = (select id from u))),
  ('liste_ic.iceal_durum', 'calisma',
   (select count(*)::int from liste_ic.iceal_durum where user_id = (select id from u) and calisma is not null)),
  ('liste_ic.iceal_oge', 'user_id',
   (select count(*)::int from liste_ic.iceal_oge where user_id = (select id from u))),
  ('liste_ic.iceal_sayfa', 'user_id',
   (select count(*)::int from liste_ic.iceal_sayfa where user_id = (select id from u))),
  ('public.content_reports', 'reporter_user_id / target_id / vaka_id',
   (select count(*)::int from public.content_reports where target_type = 'liste'
    and (reporter_user_id = (select id from u) or target_id in (select id from liste_hedefleri)
         or vaka_id in (select id from liste_vakalari)))),
  ('public.moderasyon_vakalari', 'hedef_id',
   (select count(*)::int from liste_vakalari)),
  ('public.moderasyon_kanitlari', 'vaka_id',
   (select count(*)::int from public.moderasyon_kanitlari where vaka_id in (select id from liste_vakalari))),
  ('public.moderasyon_kaydi', 'yapan / hedef_user_id / hedef_id / vaka_id',
   (select count(*)::int from public.moderasyon_kaydi where hedef_tip = 'liste'
    and (yapan = (select id from u) or hedef_user_id = (select id from u)
         or hedef_id in (select id from liste_hedefleri) or vaka_id in (select id from liste_vakalari))))
) as sayac(tablo, kolon, satir)

union all
select '8-LISTE KIMLIKLERI', 'public.kaymak_lists', 'liste_idleri', id, 1 from liste_hedefleri

order by 1, 2, 3, 4;
