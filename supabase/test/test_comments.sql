\set host  '11111111-1111-1111-1111-111111111111'
\set guest '22222222-2222-2222-2222-222222222222'
\set other '33333333-3333-3333-3333-333333333333'
create or replace function pg_temp.who(sub text, anon boolean) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub',sub,'is_anonymous',anon)::text, false); end $$;
insert into auth.users values (:'host'),(:'guest'),(:'other') on conflict do nothing;
set role authenticated;
-- fresh live event + one visible post + one kept-private post
select pg_temp.who(:'host', false);
insert into events (id,slug,name,host_name,start_date,capture_closes_at,album_closes_at)
values ('cccccccc-0000-0000-0000-000000000001','c-live','C','Maya','2026-12-01',now()+interval '1 day',now()+interval '30 days');
select pg_temp.who(:'guest', true);
insert into posts (id,event_id,guest_name,kind,media_path) values ('dddddddd-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000001','Priya','photo','x.jpg');
insert into posts (id,event_id,guest_name,kind,media_path,in_feed) values ('dddddddd-0000-0000-0000-000000000002','cccccccc-0000-0000-0000-000000000001','Priya','photo','y.jpg',false);
-- 1. other guest comments on visible post (ok), on private post (ERROR), with wrong event id (ERROR), blank (ERROR)
select pg_temp.who(:'other', true);
insert into comments (id,post_id,event_id,guest_name,body) values ('eeeeeeee-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000001','Sam','  So fun!  ');
insert into comments (post_id,event_id,guest_name,body) values ('dddddddd-0000-0000-0000-000000000002','cccccccc-0000-0000-0000-000000000001','Sam','peek');
insert into comments (post_id,event_id,guest_name,body) values ('dddddddd-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000002','Sam','wrong event');
insert into comments (post_id,event_id,guest_name,body) values ('dddddddd-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000001','Sam','   ');
select 'body trimmed' as step, body from comments;
-- 2. guest cannot delete other's comment, but can report it
select pg_temp.who(:'guest', true);
delete from comments where id = 'eeeeeeee-0000-0000-0000-000000000001';
insert into comment_reports (comment_id) values ('eeeeeeee-0000-0000-0000-000000000001');
select 'still there (1)' as step, count(*) from comments;
-- 3. host sees report, then ends event: comments still allowed on album
select pg_temp.who(:'host', false);
select 'host sees comment report (1)' as step, count(*) from comment_reports;
update events set status='ended' where id='cccccccc-0000-0000-0000-000000000001';
select pg_temp.who(:'guest', true);
insert into comments (post_id,event_id,guest_name,body) values ('dddddddd-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000001','Priya','Thanks!');
-- 4. host hides the post: others no longer see its comments; host closes album: no new comments
select pg_temp.who(:'host', false);
update posts set hidden = true where id = 'dddddddd-0000-0000-0000-000000000001';
select pg_temp.who(:'other', true);
select 'other sees comments on hidden post (expect 1: own)' as step, count(*) from comments;
select pg_temp.who(:'host', false);
update posts set hidden = false where id = 'dddddddd-0000-0000-0000-000000000001';
update events set status='closed' where id='cccccccc-0000-0000-0000-000000000001';
select pg_temp.who(:'guest', true);
insert into comments (post_id,event_id,guest_name,body) values ('dddddddd-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000001','Priya','late');
-- 5. host deletes any comment
select pg_temp.who(:'host', false);
delete from comments where id = 'eeeeeeee-0000-0000-0000-000000000001';
select 'after host delete (1)' as step, count(*) from comments;
