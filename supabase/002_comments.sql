-- Momentary Momentos Events: comments on momentos
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.
-- Guests can comment while the event is live and on the album, until it closes.
-- The host can delete any comment; guests can delete their own and report others.

create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts(id) on delete cascade,
  event_id    uuid not null references public.events(id) on delete cascade,
  author_id   uuid not null default auth.uid(),
  guest_name  text not null check (char_length(guest_name) between 1 and 40),
  body        text not null check (char_length(btrim(body)) between 1 and 300),
  created_at  timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments(post_id, created_at);
create index if not exists comments_event_idx on public.comments(event_id);

create table if not exists public.comment_reports (
  comment_id  uuid not null references public.comments(id) on delete cascade,
  user_id     uuid not null default auth.uid(),
  created_at  timestamptz not null default now(),
  primary key (comment_id, user_id)
);

-- a comment can only go on a momento that is in its event's feed and not hidden
create or replace function public.post_open_for_comments(p_post uuid, p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.posts p
                 where p.id = p_post and p.event_id = p_event and p.in_feed and not p.hidden)
     and public.event_phase(p_event) in ('live','album')
$$;

-- a little spam protection: 300 comments per person per event
create or replace function public.comments_limit()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.comments where event_id = new.event_id and author_id = new.author_id) >= 300 then
    raise exception 'You have reached the limit of comments for this event';
  end if;
  new.body := btrim(new.body);
  return new;
end $$;
drop trigger if exists comments_limit on public.comments;
create trigger comments_limit before insert on public.comments for each row execute function public.comments_limit();

alter table public.comments enable row level security;
alter table public.comment_reports enable row level security;

drop policy if exists "see comments" on public.comments;
create policy "see comments" on public.comments for select using (
  author_id = auth.uid()
  or public.is_host(event_id)
  or (public.event_phase(event_id) <> 'closed'
      and exists (select 1 from public.posts p where p.id = post_id and p.in_feed and not p.hidden))
);
drop policy if exists "comment while open" on public.comments;
create policy "comment while open" on public.comments for insert to authenticated
  with check (author_id = auth.uid() and public.post_open_for_comments(post_id, event_id));
drop policy if exists "author or host deletes comment" on public.comments;
create policy "author or host deletes comment" on public.comments for delete to authenticated
  using (author_id = auth.uid() or public.is_host(event_id));

drop policy if exists "report comment" on public.comment_reports;
create policy "report comment" on public.comment_reports for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "see comment reports" on public.comment_reports;
create policy "see comment reports" on public.comment_reports for select to authenticated using (
  user_id = auth.uid() or exists (select 1 from public.comments c where c.id = comment_id and public.is_host(c.event_id))
);

grant select on public.comments to anon;
grant select, insert, delete on public.comments, public.comment_reports to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.comments;
exception when duplicate_object then null; end $$;
