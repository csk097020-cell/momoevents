\set ON_ERROR_STOP 0
\set host  '11111111-1111-1111-1111-111111111111'
\set guest '22222222-2222-2222-2222-222222222222'
\set other '33333333-3333-3333-3333-333333333333'
insert into auth.users values (:'host'),(:'guest'),(:'other');

create or replace function pg_temp.who(sub text, anon boolean) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub',sub,'is_anonymous',anon)::text, false); end $$;

set role authenticated;
-- 1. anonymous guest cannot create an event (expect ERROR)
select pg_temp.who(:'guest', true);
insert into events (slug,name,host_name,start_date,capture_closes_at,album_closes_at)
values ('guest-try','x','x','2026-12-01',now()+interval '1 day',now()+interval '30 days');
-- 2. real host creates two events (expect INSERT 0 1 twice)
select pg_temp.who(:'host', false);
insert into events (id,slug,name,host_name,start_date,capture_closes_at,album_closes_at)
values ('aaaaaaaa-0000-0000-0000-000000000001','party-live','Party','Maya','2026-12-01',now()+interval '1 day',now()+interval '30 days');
insert into events (id,slug,name,host_name,start_date,capture_closes_at,album_closes_at)
values ('aaaaaaaa-0000-0000-0000-000000000002','party-over','Old','Maya','2026-11-01',now()-interval '1 day',now()+interval '30 days');
-- 3. guest posts to live event (expect INSERT 0 1), to album event (expect ERROR)
select pg_temp.who(:'guest', true);
insert into posts (id,event_id,guest_name,kind,media_path) values ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','Priya','photo','p1.jpg');
insert into posts (event_id,guest_name,kind,media_path) values ('aaaaaaaa-0000-0000-0000-000000000002','Priya','photo','p2.jpg');
-- 4. guest tries to hide own post / other guest tries to edit caption: both silently ignored
update posts set hidden = true, caption = 'mine' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
select pg_temp.who(:'other', true);
update posts set caption = 'hacked', guests_can_save = false where id = 'bbbbbbbb-0000-0000-0000-000000000001';
select 'after guest edits' as step, hidden, caption, guests_can_save from posts;
-- 5. host hides it; other guest no longer sees it, author still does
select pg_temp.who(:'host', false);
update posts set hidden = true, caption = 'host edit' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
select 'host view' as step, hidden, caption from posts;
select pg_temp.who(:'other', true);
select 'other sees (expect 0)' as step, count(*) from posts;
select pg_temp.who(:'guest', true);
select 'author sees (expect 1)' as step, count(*) from posts;
-- 6. other guest cannot update or delete event
select pg_temp.who(:'other', true);
update events set name = 'hacked'; delete from events;
select 'events intact (expect 2, Party)' as step, count(*), min(name) from events;
-- 7. storage: guest uploads into own folder of live event (ok), into other's folder (ERROR), into album event (ERROR)
select pg_temp.who(:'guest', true);
insert into storage.objects (bucket_id,name) values ('media','aaaaaaaa-0000-0000-0000-000000000001/22222222-2222-2222-2222-222222222222/a.jpg');
insert into storage.objects (bucket_id,name) values ('media','aaaaaaaa-0000-0000-0000-000000000001/33333333-3333-3333-3333-333333333333/a.jpg');
insert into storage.objects (bucket_id,name) values ('media','aaaaaaaa-0000-0000-0000-000000000002/22222222-2222-2222-2222-222222222222/a.jpg');
insert into storage.objects (bucket_id,name) values ('media','not-a-uuid/22222222-2222-2222-2222-222222222222/a.jpg');
-- 8. frames: anonymous cannot upload (ERROR), host can
insert into storage.objects (bucket_id,name) values ('frames','22222222-2222-2222-2222-222222222222/f.png');
select pg_temp.who(:'host', false);
insert into storage.objects (bucket_id,name) values ('frames','11111111-1111-1111-1111-111111111111/f.png');
-- 9. likes & reports
select pg_temp.who(:'guest', true);
insert into likes (post_id) values ('bbbbbbbb-0000-0000-0000-000000000001');
insert into reports (post_id) values ('bbbbbbbb-0000-0000-0000-000000000001');
select pg_temp.who(:'host', false);
select 'host sees reports (expect 1)' as step, count(*) from reports;
select pg_temp.who(:'other', true);
select 'other sees reports (expect 0)' as step, count(*) from reports;
-- 10. host ends the event early → guest can no longer post
select pg_temp.who(:'host', false);
update events set status = 'ended' where slug = 'party-live';
select pg_temp.who(:'guest', true);
insert into posts (event_id,guest_name,kind,media_path) values ('aaaaaaaa-0000-0000-0000-000000000001','Priya','photo','p3.jpg');
-- 11. anon role (not signed in) can read events
reset role; set role anon; select pg_temp.who('', false);
select 'anon reads events (expect 2)' as step, count(*) from events;
