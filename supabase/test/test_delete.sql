-- Run after mock_supabase.sql, setup.sql, 002_comments.sql and 003_delete_events.sql
\set ON_ERROR_STOP 0
\set host  '11111111-1111-1111-1111-111111111111'
\set guest '22222222-2222-2222-2222-222222222222'
\set other '33333333-3333-3333-3333-333333333333'
insert into auth.users values (:'host'),(:'guest'),(:'other');
create or replace function pg_temp.who(sub text, anon boolean) returns void language plpgsql as $$
begin perform set_config('request.jwt.claims', json_build_object('sub',sub,'is_anonymous',anon)::text, false); end $$;

insert into events (id,host_id,slug,name,host_name,start_date,capture_closes_at,album_closes_at)
values ('aaaaaaaa-0000-0000-0000-000000000001',:'host','party-live','Party','Maya','2026-12-01',now()+interval '1 day',now()+interval '30 days');
insert into posts (id,event_id,author_id,guest_name,kind,media_path,in_feed,to_host)
values ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001',:'guest','Priya','video','aaaaaaaa-0000-0000-0000-000000000001/22222222-2222-2222-2222-222222222222/v.mp4',false,false);
insert into comments (post_id,event_id,author_id,guest_name,body) values ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001',:'guest','Priya','hi');
insert into storage.objects (bucket_id,name) values
 ('media','aaaaaaaa-0000-0000-0000-000000000001/22222222-2222-2222-2222-222222222222/v.mp4'),
 ('media','aaaaaaaa-0000-0000-0000-000000000001/22222222-2222-2222-2222-222222222222/v.mp4.jpg'),
 ('media','ffffffff-0000-0000-0000-000000000009/x/other.jpg'),
 ('frames','11111111-1111-1111-1111-111111111111/f.png'),
 ('frames','33333333-3333-3333-3333-333333333333/g.png');

set role authenticated;
select pg_temp.who(:'other', true);
select 'other guest gets paths (expect 0)' as step, count(*) from event_media_paths('aaaaaaaa-0000-0000-0000-000000000001');
select 'other guest sees only own frame (expect 1)' as step, count(*) from storage.objects;
delete from events;
select 'event still there after other delete (expect 1)' as step, count(*) from events;

select pg_temp.who(:'host', false);
select 'host gets paths incl. private (expect 2)' as step, count(*) from event_media_paths('aaaaaaaa-0000-0000-0000-000000000001');
select 'host sees own media + own frame (expect 3)' as step, count(*) from storage.objects;
delete from storage.objects where name like 'aaaaaaaa-0000-0000-0000-000000000001/%' or name like '11111111-1111-1111-1111-111111111111/%' returning name;
delete from events where id = 'aaaaaaaa-0000-0000-0000-000000000001';
reset role;
select 'left after host delete (expect 0,0,0)' as step, (select count(*) from events), (select count(*) from posts), (select count(*) from comments);
select 'files left (expect other.jpg, g.png)' as step, string_agg(name, ', ' order by name) from storage.objects;
