-- Waitlist ads support: signup time, X click id, and a private counter.
-- Run this in the Supabase SQL editor for project lvypvstiaqwjtprhjmdo
-- (Dashboard → SQL Editor → New query → paste → Run).
--
-- Safe to run more than once. Sign-ups still save if you have not run it
-- yet; twclid is stored only after the column exists. The form retries
-- without twclid when PostgREST says the column is missing.
--
-- After this file, set the counter passphrase (see the bottom of this
-- file and the README). Do not put the passphrase in the public repo.

alter table public.waitlist
  add column if not exists created_at timestamptz,
  add column if not exists twclid text;

comment on column public.waitlist.created_at is
  'When the waitlist row was stored. Set by the database. Rows that existed before this column share the time of the migration.';
comment on column public.waitlist.twclid is
  'X click id from the landing URL (twclid). Optional. Cut at 500 characters.';

-- Existing rows have no original signup time. Stamp them once so later
-- inserts can use the default. Per-day totals before this migration are
-- not recoverable.
update public.waitlist
set created_at = now()
where created_at is null;

alter table public.waitlist
  alter column created_at set default now();

alter table public.waitlist
  alter column created_at set not null;

create index if not exists waitlist_created_at_idx
  on public.waitlist (created_at);

-- Passphrase hash for the private counter. RLS is on and there is no
-- policy, so the public form key cannot read or write this table.
create table if not exists public.waitlist_counter_auth (
  id boolean primary key default true check (id),
  pass_sha256 text not null,
  constraint waitlist_counter_auth_hash_check
    check (pass_sha256 ~ '^[0-9a-f]{64}$')
);

comment on table public.waitlist_counter_auth is
  'SHA-256 hex of the private waitlist counter passphrase. Not readable from the browser.';

alter table public.waitlist_counter_auth enable row level security;

revoke all on table public.waitlist_counter_auth from public, anon, authenticated;

-- Aggregates only. Never returns emails. The caller must send the
-- passphrase. Wrong passphrases raise 42501.
create or replace function public.waitlist_counter(pass text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  expected text;
  got text;
  result jsonb;
begin
  if pass is null or length(pass) < 12 or length(pass) > 200 then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select a.pass_sha256
    into expected
  from public.waitlist_counter_auth as a
  where a.id = true;

  if expected is null then
    raise exception 'counter is not set up' using errcode = '42501';
  end if;

  got := encode(sha256(convert_to(pass, 'UTF8')), 'hex');
  if got is distinct from expected then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total', (select count(*)::int from public.waitlist),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', day, 'count', n) order by day)
      from (
        select (w.created_at at time zone 'utc')::date as day, count(*)::int as n
        from public.waitlist as w
        group by 1
      ) as days
    ), '[]'::jsonb),
    'by_source', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'utm_source', src,
          'utm_medium', med,
          'utm_campaign', camp,
          'utm_content', cont,
          'twclid_present', clicks,
          'count', n
        )
        order by n desc, src, med, camp, cont
      )
      from (
        select
          coalesce(nullif(w.utm_source, ''), '(none)') as src,
          coalesce(nullif(w.utm_medium, ''), '(none)') as med,
          coalesce(nullif(w.utm_campaign, ''), '(none)') as camp,
          coalesce(nullif(w.utm_content, ''), '(none)') as cont,
          count(*) filter (where w.twclid is not null and w.twclid <> '')::int as clicks,
          count(*)::int as n
        from public.waitlist as w
        group by 1, 2, 3, 4
      ) as sources
    ), '[]'::jsonb)
  )
  into result;

  return result;
end;
$$;

comment on function public.waitlist_counter(text) is
  'Private waitlist totals for the owner. Returns counts only. Requires the counter passphrase.';

revoke all on function public.waitlist_counter(text) from public;
revoke all on function public.waitlist_counter(text) from anon, authenticated;
grant execute on function public.waitlist_counter(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- Set the passphrase after the statements above succeed. Replace
-- YOUR_LONG_PASSPHRASE with at least 12 characters. Keep it offline.
-- Do not paste the passphrase into this repository.
--
-- insert into public.waitlist_counter_auth (id, pass_sha256)
-- values (
--   true,
--   encode(sha256(convert_to('YOUR_LONG_PASSPHRASE', 'UTF8')), 'hex')
-- )
-- on conflict (id) do update
-- set pass_sha256 = excluded.pass_sha256;
