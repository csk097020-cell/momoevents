-- Momentary Momentos Events: let hosts delete an event and its files
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.
-- Deleting the event row already removes its posts, likes, reports and comments (on delete cascade).
-- This adds what the app needs to also remove the photos, videos and uploaded frame from storage.

-- Supabase Storage only deletes files the person can also "see", so hosts get read access
-- to their own events' media and their own frames. (Both buckets are public anyway.)
drop policy if exists "hosts see hosted media" on storage.objects;
create policy "hosts see hosted media" on storage.objects for select to authenticated using (
  bucket_id = 'media'
  and exists (select 1 from public.events e where e.id::text = (storage.foldername(objects.name))[1] and e.host_id = auth.uid())
);
drop policy if exists "hosts see own frames" on storage.objects;
create policy "hosts see own frames" on storage.objects for select to authenticated using (
  bucket_id = 'frames' and (storage.foldername(name))[1] = auth.uid()::text
);

-- every media file stored for one event, including momentos guests kept to themselves
-- and video still pictures; only that event's host gets anything back
create or replace function public.event_media_paths(p_event uuid)
returns setof text language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where public.is_host(p_event)
    and o.bucket_id = 'media'
    and o.name like p_event::text || '/%'
$$;
revoke all on function public.event_media_paths(uuid) from public, anon;
grant execute on function public.event_media_paths(uuid) to authenticated;

-- fix: inside "exists (select … from events e …)" a bare `name` meant the event's name, not the file's,
-- so hosts could never remove guests' files. Same rule as setup.sql, now pointing at the file name.
drop policy if exists "remove own or hosted media" on storage.objects;
create policy "remove own or hosted media" on storage.objects for delete to authenticated using (
  bucket_id = 'media' and (
    (storage.foldername(name))[2] = auth.uid()::text
    or exists (select 1 from public.events e where e.id::text = (storage.foldername(objects.name))[1] and e.host_id = auth.uid())
  )
);
