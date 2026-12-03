-- Momentary Momentos Events: database setup
-- Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to run again: it only creates what is missing and replaces its own functions and rules.

-- ─────────────────────────── Tables ───────────────────────────

create table if not exists public.events (
  id                uuid primary key default gen_random_uuid(),
  slug              text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  host_id           uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name              text not null check (char_length(name) between 1 and 80),
  host_name         text not null check (char_length(host_name) between 1 and 60),
  start_date        date not null,
  end_date          date,
  start_time        time not null default '19:00',
  end_time          time not null default '23:00',
  timezone          text not null default 'America/Chicago',
  frame             jsonb not null default '{}'::jsonb,   -- colours, pattern, wording rows, lettering, uploaded frame path
  schedule          jsonb not null default '[]'::jsonb,   -- [{"time":"20:30","label":"Toasts"}]
  capture_closes_at timestamptz not null,                 -- frame retires; feed becomes an album
  album_closes_at   timestamptz not null,                 -- album closes for guests
  status            text not null default 'live' check (status in ('live','ended','closed')), -- host can end or close early
  paid              boolean not null default true,        -- Stripe later: default false, set true by the payment webhook
  created_at        timestamptz not null default now()
);

create table if not exists public.posts (
  id               uuid primary key default gen_random_uuid(),
  event_id         uuid not null references public.events(id) on delete cascade,
  author_id        uuid not null default auth.uid(),
  guest_name       text not null check (char_length(guest_name) between 1 and 40),
  kind             text not null check (kind in ('photo','video')),
  media_path       text not null,
  caption          text not null default '' check (char_length(caption) <= 120),
  in_feed          boolean not null default true,   -- posted to the event feed
  to_host          boolean not null default true,   -- sent to the host
  guests_can_save  boolean not null default true,   -- other guests may save it
  hidden           boolean not null default false,  -- hidden by the host for everyone
  created_at       timestamptz not null default now()
);
create index if not exists posts_event_idx on public.posts(event_id, created_at);

create table if not exists public.likes (
  post_id  uuid not null references public.posts(id) on delete cascade,
  user_id  uuid not null default auth.uid(),
  primary key (post_id, user_id)
);

create table if not exists public.reports (
  post_id  uuid not null references public.posts(id) on delete cascade,
  user_id  uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- ─────────────────────────── Helpers ───────────────────────────

-- live → album → closed, by the clock or the host's early end/close
create or replace function public.event_phase(p_event uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when e.status = 'closed' or now() >= e.album_closes_at then 'closed'
    when e.status = 'ended'  or now() >= e.capture_closes_at then 'album'
    else 'live' end
  from public.events e where e.id = p_event
$$;

create or replace function public.event_phase_text(p_event text)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  return public.event_phase(p_event::uuid);
exception when others then
  return null;
end $$;

create or replace function public.is_host(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events where id = p_event and host_id = auth.uid())
$$;

-- hosts use a real (email) account; guests use an anonymous one
create or replace function public.is_real_user()
returns boolean language sql stable as $$
  select auth.uid() is not null and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
$$;

-- guests can change only their own post's sharing/caption; the host can only hide/show
create or replace function public.posts_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.id := old.id; new.event_id := old.event_id; new.author_id := old.author_id;
  new.kind := old.kind; new.media_path := old.media_path; new.created_at := old.created_at;
  if not public.is_host(old.event_id) then new.hidden := old.hidden; end if;
  if old.author_id is distinct from auth.uid() then
    new.guest_name := old.guest_name; new.caption := old.caption; new.in_feed := old.in_feed;
    new.to_host := old.to_host; new.guests_can_save := old.guests_can_save;
  end if;
  return new;
end $$;
drop trigger if exists posts_guard on public.posts;
create trigger posts_guard before update on public.posts for each row execute function public.posts_guard();

-- a little spam protection: 150 momentos per guest per event
create or replace function public.posts_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.posts where event_id = new.event_id and author_id = new.author_id) >= 150 then
    raise exception 'You have reached the limit of momentos for this event';
  end if;
  return new;
end $$;
drop trigger if exists posts_limit on public.posts;
create trigger posts_limit before insert on public.posts for each row execute function public.posts_limit();

-- ─────────────────────────── Row level security ───────────────────────────

alter table public.events  enable row level security;
alter table public.posts   enable row level security;
alter table public.likes   enable row level security;
alter table public.reports enable row level security;

drop policy if exists "events readable by link" on public.events;
create policy "events readable by link" on public.events for select using (true);
drop policy if exists "hosts create events" on public.events;
create policy "hosts create events" on public.events for insert to authenticated
  with check (public.is_real_user() and host_id = auth.uid());
drop policy if exists "hosts edit their events" on public.events;
create policy "hosts edit their events" on public.events for update to authenticated
  using (host_id = auth.uid()) with check (host_id = auth.uid());
drop policy if exists "hosts delete their events" on public.events;
create policy "hosts delete their events" on public.events for delete to authenticated
  using (host_id = auth.uid());

drop policy if exists "see posts" on public.posts;
create policy "see posts" on public.posts for select using (
  author_id = auth.uid()
  or (public.is_host(event_id) and (to_host or in_feed))
  or (in_feed and not hidden and public.event_phase(event_id) <> 'closed')
);
drop policy if exists "guests post while live" on public.posts;
create policy "guests post while live" on public.posts for insert to authenticated
  with check (author_id = auth.uid() and not hidden and public.event_phase(event_id) = 'live');
drop policy if exists "author or host updates" on public.posts;
create policy "author or host updates" on public.posts for update to authenticated
  using (author_id = auth.uid() or public.is_host(event_id));
drop policy if exists "author or host deletes" on public.posts;
create policy "author or host deletes" on public.posts for delete to authenticated
  using (author_id = auth.uid() or public.is_host(event_id));

drop policy if exists "see likes" on public.likes;
create policy "see likes" on public.likes for select using (true);
drop policy if exists "like" on public.likes;
create policy "like" on public.likes for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "unlike" on public.likes;
create policy "unlike" on public.likes for delete to authenticated using (user_id = auth.uid());

drop policy if exists "report" on public.reports;
create policy "report" on public.reports for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "see reports" on public.reports;
create policy "see reports" on public.reports for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.posts p where p.id = post_id and public.is_host(p.event_id))
);

grant select on public.events, public.posts, public.likes to anon;
grant select, insert, update, delete on public.events, public.posts, public.likes, public.reports to authenticated;

-- ─────────────────────────── Storage ───────────────────────────
-- media: guests' framed momentos at  <event id>/<guest id>/<file>
-- frames: hosts' uploaded frame art at <host id>/<file>

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 26214400, array['image/jpeg','image/png','video/mp4','video/webm','video/quicktime']),
       ('frames', 'frames', true, 10485760, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "guests upload while live" on storage.objects;
create policy "guests upload while live" on storage.objects for insert to authenticated with check (
  bucket_id = 'media'
  and (storage.foldername(name))[2] = auth.uid()::text
  and public.event_phase_text((storage.foldername(name))[1]) = 'live'
);
drop policy if exists "remove own or hosted media" on storage.objects;
create policy "remove own or hosted media" on storage.objects for delete to authenticated using (
  bucket_id = 'media' and (
    (storage.foldername(name))[2] = auth.uid()::text
    or exists (select 1 from public.events e where e.id::text = (storage.foldername(objects.name))[1] and e.host_id = auth.uid())
  )
);
drop policy if exists "hosts upload frames" on storage.objects;
create policy "hosts upload frames" on storage.objects for insert to authenticated with check (
  bucket_id = 'frames' and public.is_real_user() and (storage.foldername(name))[1] = auth.uid()::text
);
drop policy if exists "hosts remove frames" on storage.objects;
create policy "hosts remove frames" on storage.objects for delete to authenticated using (
  bucket_id = 'frames' and (storage.foldername(name))[1] = auth.uid()::text
);

-- ─────────────────────────── Live feed ───────────────────────────
do $$ begin
  alter publication supabase_realtime add table public.posts;
exception when duplicate_object then null; end $$;
