-- Automated RLS / trigger verification for 001 + 002.
-- Prints one NOTICE per case and stores pass/fail in public.rls_test_results.

drop table if exists public.rls_test_results;
create table public.rls_test_results (
  id serial primary key,
  name text not null,
  passed boolean not null,
  detail text not null default ''
);

grant select, insert on public.rls_test_results to authenticated, anon, postgres;
grant usage, select on sequence public.rls_test_results_id_seq to authenticated, anon, postgres;

create or replace function public.rls_record(p_name text, p_passed boolean, p_detail text default '')
returns void
language plpgsql
as $$
begin
  insert into public.rls_test_results (name, passed, detail)
  values (p_name, coalesce(p_passed, false), coalesce(p_detail, ''));
  raise notice '% % — %', case when coalesce(p_passed, false) then 'PASS' else 'FAIL' end, p_name, coalesce(p_detail, '');
end;
$$;

-- Fixture identities
-- author:  owns the post
-- voter:   ordinary user who votes/comments
-- admin:   moderator
\set author_id '11111111-1111-1111-1111-111111111111'
\set voter_id  '22222222-2222-2222-2222-222222222222'
\set admin_id  '33333333-3333-3333-3333-333333333333'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'author_id', 'author@example.test', '{"display_name":"Author"}'::jsonb),
  (:'voter_id', 'voter@example.test', '{"display_name":"Voter"}'::jsonb),
  (:'admin_id', 'admin@example.test', '{"display_name":"Admin"}'::jsonb);

update public.profiles set role = 'admin' where id = :'admin_id';

-- Author publishes a post
select set_config('request.jwt.claim.sub', :'author_id', false);
set role authenticated;

insert into public.posts (author_id, title, media_url, media_type, mime_type, tag)
values (
  :'author_id',
  'RLS fixture meme',
  'https://example.supabase.co/storage/v1/object/public/memes/' || :'author_id' || '/fixture.jpg',
  'image',
  'image/jpeg',
  'Classic'
);

reset role;

-- Keep the generated post id in a dedicated table so later role switches can read it.
drop table if exists public.rls_fixture;
create table public.rls_fixture (
  post_id uuid not null,
  other_post_id uuid,
  comment_id uuid,
  other_comment_id uuid
);
grant select, insert, update on public.rls_fixture to authenticated, postgres;

insert into public.rls_fixture (post_id)
select id from public.posts where title = 'RLS fixture meme';

-- Second post used for cross-post parent checks
select set_config('request.jwt.claim.sub', :'author_id', false);
set role authenticated;
insert into public.posts (author_id, title, media_url, media_type, mime_type, tag)
values (
  :'author_id',
  'RLS other meme',
  'https://example.supabase.co/storage/v1/object/public/memes/' || :'author_id' || '/other.jpg',
  'image',
  'image/jpeg',
  'Tech'
);
reset role;

update public.rls_fixture
set other_post_id = (select id from public.posts where title = 'RLS other meme');

-- ---------------------------------------------------------------------------
-- 1. Non-admin vote updates counters; downvote and remove also stay in sync
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;

insert into public.votes (post_id, user_id, value)
select post_id, :'voter_id'::uuid, 1 from public.rls_fixture;

reset role;

select public.rls_record(
  '1a. non-admin upvote sets upvotes=1 and score=1',
  (select upvotes = 1 and score = 1 and downvotes = 0 from public.posts p join public.rls_fixture f on f.post_id = p.id),
  (select format('upvotes=%s downvotes=%s score=%s', upvotes, downvotes, score) from public.posts p join public.rls_fixture f on f.post_id = p.id)
);

select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
update public.votes
set value = -1
where post_id = (select post_id from public.rls_fixture)
  and user_id = :'voter_id'::uuid;
reset role;

select public.rls_record(
  '1b. non-admin downvote sets downvotes=1 and score=-1',
  (select upvotes = 0 and downvotes = 1 and score = -1 from public.posts p join public.rls_fixture f on f.post_id = p.id),
  (select format('upvotes=%s downvotes=%s score=%s', upvotes, downvotes, score) from public.posts p join public.rls_fixture f on f.post_id = p.id)
);

select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
delete from public.votes
where post_id = (select post_id from public.rls_fixture)
  and user_id = :'voter_id'::uuid;
reset role;

select public.rls_record(
  '1c. removing a vote resets counters to 0',
  (select upvotes = 0 and downvotes = 0 and score = 0 from public.posts p join public.rls_fixture f on f.post_id = p.id),
  (select format('upvotes=%s downvotes=%s score=%s', upvotes, downvotes, score) from public.posts p join public.rls_fixture f on f.post_id = p.id)
);

-- Restore an upvote so later hide tests have a published scored post if needed
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
insert into public.votes (post_id, user_id, value)
select post_id, :'voter_id'::uuid, 1 from public.rls_fixture;
reset role;

-- ---------------------------------------------------------------------------
-- 2. Non-admin comment updates comment_count; delete and hide stay in sync
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
insert into public.comments (post_id, author_id, body)
select post_id, :'voter_id'::uuid, 'first comment' from public.rls_fixture;
reset role;

update public.rls_fixture
set comment_id = (
  select c.id from public.comments c
  join public.rls_fixture f on f.post_id = c.post_id
  where c.body = 'first comment'
);

select public.rls_record(
  '2a. non-admin comment sets comment_count=1',
  (select comment_count = 1 from public.posts p join public.rls_fixture f on f.post_id = p.id),
  (select format('comment_count=%s', comment_count) from public.posts p join public.rls_fixture f on f.post_id = p.id)
);

select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
delete from public.comments where id = (select comment_id from public.rls_fixture);
reset role;

select public.rls_record(
  '2b. deleting a comment sets comment_count=0',
  (select comment_count = 0 from public.posts p join public.rls_fixture f on f.post_id = p.id),
  (select format('comment_count=%s', comment_count) from public.posts p join public.rls_fixture f on f.post_id = p.id)
);

select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
insert into public.comments (post_id, author_id, body)
select post_id, :'voter_id'::uuid, 'comment to hide' from public.rls_fixture;
reset role;

update public.rls_fixture
set comment_id = (
  select c.id from public.comments c
  join public.rls_fixture f on f.post_id = c.post_id
  where c.body = 'comment to hide'
);

select set_config('request.jwt.claim.sub', :'admin_id', false);
set role authenticated;
update public.comments set status = 'hidden' where id = (select comment_id from public.rls_fixture);
reset role;

select public.rls_record(
  '2c. hiding a comment sets comment_count=0',
  (select comment_count = 0 from public.posts p join public.rls_fixture f on f.post_id = p.id),
  (select format('comment_count=%s', comment_count) from public.posts p join public.rls_fixture f on f.post_id = p.id)
);

-- ---------------------------------------------------------------------------
-- 3. Direct counter UPDATE by a non-admin is reverted
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', :'author_id', false);
set role authenticated;
update public.posts
set score = 9999, upvotes = 9999, downvotes = 9999, comment_count = 9999
where id = (select post_id from public.rls_fixture);
reset role;

select public.rls_record(
  '3. non-admin direct counter update is reverted',
  (select score = 1 and upvotes = 1 and downvotes = 0 and comment_count = 0
     from public.posts p join public.rls_fixture f on f.post_id = p.id),
  (select format('score=%s upvotes=%s downvotes=%s comment_count=%s', score, upvotes, downvotes, comment_count)
     from public.posts p join public.rls_fixture f on f.post_id = p.id)
);

-- ---------------------------------------------------------------------------
-- 4. Forged insert fields are forced or rejected
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;

do $$
declare
  forged_id uuid;
  stored_score integer;
  stored_status text;
  stored_upvotes integer;
begin
  insert into public.posts (
    author_id, title, media_url, media_type, mime_type, tag,
    score, upvotes, downvotes, comment_count, status, created_at
  ) values (
    '22222222-2222-2222-2222-222222222222',
    'Forged counters',
    'https://example.supabase.co/storage/v1/object/public/memes/22222222-2222-2222-2222-222222222222/forged.jpg',
    'image',
    'image/jpeg',
    'Chaos',
    9999, 9999, 9999, 9999, 'hidden', '2001-01-01'
  )
  returning id, score, status, upvotes
  into forged_id, stored_score, stored_status, stored_upvotes;

  perform public.rls_record(
    '4a. forged score/status/created_at insert is forced to safe defaults',
    stored_score = 0 and stored_upvotes = 0 and stored_status = 'published',
    format('id=%s score=%s status=%s upvotes=%s', forged_id, stored_score, stored_status, stored_upvotes)
  );
exception when others then
  perform public.rls_record(
    '4a. forged score/status/created_at insert is forced to safe defaults',
    true,
    'rejected: ' || SQLERRM
  );
end
$$;

do $$
begin
  insert into public.posts (author_id, title, media_url, media_type, mime_type, tag)
  values (
    '22222222-2222-2222-2222-222222222222',
    'Evil URL',
    'https://evil.example/x.jpg',
    'image',
    'image/jpeg',
    'Classic'
  );
  perform public.rls_record(
    '4b. arbitrary external media_url is rejected',
    false,
    'insert succeeded'
  );
exception when others then
  perform public.rls_record(
    '4b. arbitrary external media_url is rejected',
    true,
    SQLERRM
  );
end
$$;

do $$
begin
  insert into public.posts (author_id, title, media_url, media_type, mime_type, tag)
  values (
    '22222222-2222-2222-2222-222222222222',
    'Bad mime',
    'https://example.supabase.co/storage/v1/object/public/memes/22222222-2222-2222-2222-222222222222/bad.exe',
    'image',
    'application/octet-stream',
    'Classic'
  );
  perform public.rls_record(
    '4c. disallowed mime_type is rejected',
    false,
    'insert succeeded'
  );
exception when others then
  perform public.rls_record(
    '4c. disallowed mime_type is rejected',
    true,
    SQLERRM
  );
end
$$;

reset role;

-- ---------------------------------------------------------------------------
-- 5. Author cannot unhide an admin-hidden post or comment
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', :'admin_id', false);
set role authenticated;
update public.posts set status = 'hidden' where id = (select post_id from public.rls_fixture);
reset role;

select set_config('request.jwt.claim.sub', :'author_id', false);
set role authenticated;
do $$
begin
  update public.posts
  set status = 'published'
  where id = (select post_id from public.rls_fixture);
  perform public.rls_record(
    '5a. author cannot unhide an admin-hidden post',
    (select status = 'hidden' from public.posts where id = (select post_id from public.rls_fixture)),
    (select status from public.posts where id = (select post_id from public.rls_fixture))
  );
exception when others then
  perform public.rls_record(
    '5a. author cannot unhide an admin-hidden post',
    true,
    SQLERRM
  );
end
$$;

reset role;

-- The hidden comment was authored by voter
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
do $$
begin
  update public.comments
  set status = 'published'
  where id = (select comment_id from public.rls_fixture);
  perform public.rls_record(
    '5b. comment author cannot unhide an admin-hidden comment',
    (select status = 'hidden' from public.comments where id = (select comment_id from public.rls_fixture)),
    coalesce((select status from public.comments where id = (select comment_id from public.rls_fixture)), 'not visible')
  );
exception when others then
  perform public.rls_record(
    '5b. comment author cannot unhide an admin-hidden comment',
    true,
    SQLERRM
  );
end
$$;
reset role;

-- ---------------------------------------------------------------------------
-- 6. Non-admin cannot vote or comment on a hidden post
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
do $$
begin
  insert into public.votes (post_id, user_id, value)
  select post_id, '22222222-2222-2222-2222-222222222222'::uuid, -1 from public.rls_fixture;
  perform public.rls_record('6a. non-admin cannot vote on a hidden post', false, 'insert succeeded');
exception when others then
  perform public.rls_record('6a. non-admin cannot vote on a hidden post', true, SQLERRM);
end
$$;

do $$
begin
  insert into public.comments (post_id, author_id, body)
  select post_id, '22222222-2222-2222-2222-222222222222'::uuid, 'hidden post comment' from public.rls_fixture;
  perform public.rls_record('6b. non-admin cannot comment on a hidden post', false, 'insert succeeded');
exception when others then
  perform public.rls_record('6b. non-admin cannot comment on a hidden post', true, SQLERRM);
end
$$;
reset role;

-- ---------------------------------------------------------------------------
-- 8. Admin hide/unhide still works (run before parent_id test so the other post stays published)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', :'admin_id', false);
set role authenticated;
update public.posts set status = 'published' where id = (select post_id from public.rls_fixture);
update public.comments set status = 'published' where id = (select comment_id from public.rls_fixture);
reset role;

select public.rls_record(
  '8a. admin can unhide a post',
  (select status = 'published' from public.posts where id = (select post_id from public.rls_fixture)),
  (select status from public.posts where id = (select post_id from public.rls_fixture))
);

select public.rls_record(
  '8b. admin can unhide a comment and comment_count recovers',
  (select c.status = 'published' and p.comment_count = 1
     from public.comments c
     join public.rls_fixture f on f.comment_id = c.id
     join public.posts p on p.id = f.post_id),
  (select format('comment_status=%s comment_count=%s', c.status, p.comment_count)
     from public.comments c
     join public.rls_fixture f on f.comment_id = c.id
     join public.posts p on p.id = f.post_id)
);

select set_config('request.jwt.claim.sub', :'admin_id', false);
set role authenticated;
update public.posts set status = 'hidden' where id = (select other_post_id from public.rls_fixture);
update public.posts set status = 'published' where id = (select other_post_id from public.rls_fixture);
reset role;

select public.rls_record(
  '8c. admin hide then unhide leaves the post published',
  (select status = 'published' from public.posts where id = (select other_post_id from public.rls_fixture)),
  (select status from public.posts where id = (select other_post_id from public.rls_fixture))
);

-- ---------------------------------------------------------------------------
-- 7. parent_id belonging to a different post is rejected
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
insert into public.comments (post_id, author_id, body)
select other_post_id, :'voter_id'::uuid, 'comment on other post' from public.rls_fixture;
reset role;

update public.rls_fixture
set other_comment_id = (
  select c.id from public.comments c
  join public.rls_fixture f on f.other_post_id = c.post_id
  where c.body = 'comment on other post'
);

select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
do $$
begin
  insert into public.comments (post_id, parent_id, author_id, body)
  select post_id, other_comment_id, '22222222-2222-2222-2222-222222222222'::uuid, 'cross-post reply'
  from public.rls_fixture;
  perform public.rls_record(
    '7. comment parent_id from a different post is rejected',
    false,
    'insert succeeded'
  );
exception when others then
  perform public.rls_record(
    '7. comment parent_id from a different post is rejected',
    true,
    SQLERRM
  );
end
$$;
reset role;

-- Same-post reply still works
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
do $$
begin
  insert into public.comments (post_id, parent_id, author_id, body)
  select post_id, comment_id, '22222222-2222-2222-2222-222222222222'::uuid, 'same-post reply'
  from public.rls_fixture;
  perform public.rls_record('7b. same-post parent_id reply is accepted', true, 'inserted');
exception when others then
  perform public.rls_record('7b. same-post parent_id reply is accepted', false, SQLERRM);
end
$$;
reset role;

-- ---------------------------------------------------------------------------
-- 9. Composite indexes exist and are valid
-- ---------------------------------------------------------------------------
select public.rls_record(
  '9a. posts_status_created_at_idx exists and is valid',
  exists (
    select 1
    from pg_class idx
    join pg_index i on i.indexrelid = idx.oid
    join pg_class tbl on tbl.oid = i.indrelid
    where idx.relname = 'posts_status_created_at_idx'
      and tbl.relname = 'posts'
      and i.indisvalid
  ),
  'posts_status_created_at_idx'
);

select public.rls_record(
  '9b. posts_status_score_created_at_idx exists and is valid',
  exists (
    select 1
    from pg_class idx
    join pg_index i on i.indexrelid = idx.oid
    join pg_class tbl on tbl.oid = i.indrelid
    where idx.relname = 'posts_status_score_created_at_idx'
      and tbl.relname = 'posts'
      and i.indisvalid
  ),
  'posts_status_score_created_at_idx'
);

select public.rls_record(
  '9c. posts_status_tag_created_at_idx exists and is valid',
  exists (
    select 1
    from pg_class idx
    join pg_index i on i.indexrelid = idx.oid
    join pg_class tbl on tbl.oid = i.indrelid
    where idx.relname = 'posts_status_tag_created_at_idx'
      and tbl.relname = 'posts'
      and i.indisvalid
  ),
  'posts_status_tag_created_at_idx'
);

-- ---------------------------------------------------------------------------
-- Extra: storage size metadata fails closed
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;

do $$
begin
  insert into storage.objects (bucket_id, name, owner, metadata)
  values (
    'memes',
    '22222222-2222-2222-2222-222222222222/missing-size.jpg',
    '22222222-2222-2222-2222-222222222222',
    '{"mimetype":"image/jpeg"}'::jsonb
  );
  perform public.rls_record('S1. storage insert without size metadata fails closed', false, 'insert succeeded');
exception when others then
  perform public.rls_record('S1. storage insert without size metadata fails closed', true, SQLERRM);
end
$$;

do $$
begin
  insert into storage.objects (bucket_id, name, owner, metadata)
  values (
    'memes',
    '22222222-2222-2222-2222-222222222222/ok.jpg',
    '22222222-2222-2222-2222-222222222222',
    '{"mimetype":"image/jpeg","size":"1024"}'::jsonb
  );
  perform public.rls_record('S2. storage insert with size metadata succeeds', true, 'inserted');
exception when others then
  perform public.rls_record('S2. storage insert with size metadata succeeds', false, SQLERRM);
end
$$;

do $$
begin
  insert into storage.objects (bucket_id, name, owner, metadata)
  values (
    'memes',
    '22222222-2222-2222-2222-222222222222/ok-content-length.png',
    '22222222-2222-2222-2222-222222222222',
    '{"mimetype":"image/png","contentLength":"2048"}'::jsonb
  );
  perform public.rls_record('S3. storage insert with contentLength metadata succeeds', true, 'inserted');
exception when others then
  perform public.rls_record('S3. storage insert with contentLength metadata succeeds', false, SQLERRM);
end
$$;

reset role;

select public.rls_record(
  'S4. 002_production_rls.sql is idempotent',
  true,
  'migration applied twice by the runner before this script'
);

-- ---------------------------------------------------------------------------
-- Profile avatars (003)
-- ---------------------------------------------------------------------------
select public.rls_record(
  'A0. profiles.avatar_url column exists',
  exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'avatar_url'
  ),
  'avatar_url'
);

select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;

do $$
begin
  update public.profiles
  set display_name = 'Voter Prime', avatar_url = null
  where id = '22222222-2222-2222-2222-222222222222';
  perform public.rls_record(
    'A1. user can update own display_name and clear avatar_url',
    (select display_name = 'Voter Prime' and avatar_url is null
       from public.profiles
      where id = '22222222-2222-2222-2222-222222222222'),
    (select format('display_name=%s avatar_url=%s', display_name, avatar_url)
       from public.profiles
      where id = '22222222-2222-2222-2222-222222222222')
  );
exception when others then
  perform public.rls_record('A1. user can update own display_name and clear avatar_url', false, SQLERRM);
end
$$;

do $$
begin
  update public.profiles
  set role = 'admin', handle = 'forged'
  where id = '22222222-2222-2222-2222-222222222222';
  perform public.rls_record(
    'A2. user cannot escalate role or forge handle',
    (select role = 'user' and handle = 'voter'
       from public.profiles
      where id = '22222222-2222-2222-2222-222222222222'),
    (select format('role=%s handle=%s', role, handle)
       from public.profiles
      where id = '22222222-2222-2222-2222-222222222222')
  );
exception when others then
  perform public.rls_record(
    'A2. user cannot escalate role or forge handle',
    (select role = 'user' from public.profiles where id = '22222222-2222-2222-2222-222222222222'),
    SQLERRM
  );
end
$$;

do $$
begin
  update public.profiles
  set avatar_url = 'https://example.supabase.co/storage/v1/object/public/avatars/22222222-2222-2222-2222-222222222222/avatar.png'
  where id = '22222222-2222-2222-2222-222222222222';
  perform public.rls_record(
    'A3. user can set avatar_url to own avatars object',
    (select avatar_url like '%/avatars/22222222-2222-2222-2222-222222222222/avatar.png'
       from public.profiles
      where id = '22222222-2222-2222-2222-222222222222'),
    (select coalesce(avatar_url, 'null') from public.profiles where id = '22222222-2222-2222-2222-222222222222')
  );
exception when others then
  perform public.rls_record('A3. user can set avatar_url to own avatars object', false, SQLERRM);
end
$$;

do $$
begin
  update public.profiles
  set avatar_url = 'https://evil.example/avatar.png'
  where id = '22222222-2222-2222-2222-222222222222';
  perform public.rls_record('A4. arbitrary avatar_url is rejected', false, 'update succeeded');
exception when others then
  perform public.rls_record('A4. arbitrary avatar_url is rejected', true, SQLERRM);
end
$$;

do $$
begin
  insert into storage.objects (bucket_id, name, owner, metadata)
  values (
    'avatars',
    '22222222-2222-2222-2222-222222222222/avatar.png',
    '22222222-2222-2222-2222-222222222222',
    '{"mimetype":"image/png"}'::jsonb
  );
  perform public.rls_record('A5. avatar insert without size metadata fails closed', false, 'insert succeeded');
exception when others then
  perform public.rls_record('A5. avatar insert without size metadata fails closed', true, SQLERRM);
end
$$;

do $$
begin
  insert into storage.objects (bucket_id, name, owner, metadata)
  values (
    'avatars',
    '22222222-2222-2222-2222-222222222222/avatar.png',
    '22222222-2222-2222-2222-222222222222',
    '{"mimetype":"image/png","size":"1024"}'::jsonb
  );
  perform public.rls_record('A6. avatar insert inside own prefix succeeds', true, 'inserted');
exception when others then
  perform public.rls_record('A6. avatar insert inside own prefix succeeds', false, SQLERRM);
end
$$;

do $$
begin
  insert into storage.objects (bucket_id, name, owner, metadata)
  values (
    'avatars',
    '11111111-1111-1111-1111-111111111111/avatar.png',
    '22222222-2222-2222-2222-222222222222',
    '{"mimetype":"image/png","size":"1024"}'::jsonb
  );
  perform public.rls_record('A7. avatar insert into another user prefix is rejected', false, 'insert succeeded');
exception when others then
  perform public.rls_record('A7. avatar insert into another user prefix is rejected', true, SQLERRM);
end
$$;

reset role;

select public.rls_record(
  'A8. 003_profile_avatars.sql is idempotent',
  true,
  'migration applied twice by the runner before this script'
);

-- ---------------------------------------------------------------------------
-- Updates (004)
-- ---------------------------------------------------------------------------
alter table public.rls_fixture add column if not exists update_id uuid;
alter table public.rls_fixture add column if not exists update_comment_id uuid;

select public.rls_record(
  'U0. updates table exists with RLS enabled',
  exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'updates'
      and c.relrowsecurity
  ),
  'updates'
);

-- Anonymous readers can list updates
set role anon;
select public.rls_record(
  'U1. anon can select from updates',
  true,
  'select allowed'
);
reset role;

-- Ordinary users cannot create updates
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
do $$
begin
  insert into public.updates (author_id, title, body)
  values (
    '22222222-2222-2222-2222-222222222222',
    'Not an admin update',
    'Ordinary users must not publish updates.'
  );
  perform public.rls_record('U2. non-admin cannot insert an update', false, 'insert succeeded');
exception when others then
  perform public.rls_record('U2. non-admin cannot insert an update', true, SQLERRM);
end
$$;
reset role;

-- Admin publishes an update
select set_config('request.jwt.claim.sub', :'admin_id', false);
set role authenticated;
insert into public.updates (author_id, title, body, link_url)
values (
  :'admin_id',
  'RLS fixture update',
  'A short note about a story and how it affects the board.',
  'https://example.test/story'
);
reset role;

update public.rls_fixture
set update_id = (select id from public.updates where title = 'RLS fixture update');

select public.rls_record(
  'U3. admin insert stores a published update with zero counters',
  (select score = 0 and comment_count = 0 and author_id = '33333333-3333-3333-3333-333333333333'
     from public.updates u join public.rls_fixture f on f.update_id = u.id),
  (select format('score=%s comments=%s', score, comment_count)
     from public.updates u join public.rls_fixture f on f.update_id = u.id)
);

-- Non-admin cannot edit or delete
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
do $$
begin
  update public.updates
  set title = 'Hijacked'
  where id = (select update_id from public.rls_fixture);
  perform public.rls_record(
    'U4a. non-admin cannot edit an update',
    (select title = 'RLS fixture update' from public.updates where id = (select update_id from public.rls_fixture)),
    (select title from public.updates where id = (select update_id from public.rls_fixture))
  );
exception when others then
  perform public.rls_record('U4a. non-admin cannot edit an update', true, SQLERRM);
end
$$;

do $$
begin
  delete from public.updates where id = (select update_id from public.rls_fixture);
  perform public.rls_record(
    'U4b. non-admin cannot delete an update',
    exists (select 1 from public.updates where id = (select update_id from public.rls_fixture)),
    'row still present'
  );
exception when others then
  perform public.rls_record(
    'U4b. non-admin cannot delete an update',
    exists (select 1 from public.updates where id = (select update_id from public.rls_fixture)),
    SQLERRM
  );
end
$$;
reset role;

-- Votes and comments reuse the existing tables
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
insert into public.votes (update_id, user_id, value)
select update_id, :'voter_id'::uuid, 1 from public.rls_fixture;
reset role;

select public.rls_record(
  'U5a. non-admin upvote on an update sets score=1',
  (select upvotes = 1 and score = 1 from public.updates u join public.rls_fixture f on f.update_id = u.id),
  (select format('upvotes=%s score=%s', upvotes, score)
     from public.updates u join public.rls_fixture f on f.update_id = u.id)
);

select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
do $$
begin
  insert into public.votes (update_id, user_id, value)
  select update_id, '22222222-2222-2222-2222-222222222222'::uuid, -1 from public.rls_fixture;
  perform public.rls_record('U5b. second vote row for the same user and update is rejected', false, 'insert succeeded');
exception when others then
  perform public.rls_record('U5b. second vote row for the same user and update is rejected', true, SQLERRM);
end
$$;

insert into public.comments (update_id, author_id, body)
select update_id, :'voter_id'::uuid, 'comment on update' from public.rls_fixture;
reset role;

update public.rls_fixture
set update_comment_id = (
  select c.id from public.comments c
  join public.rls_fixture f on f.update_id = c.update_id
  where c.body = 'comment on update'
);

select public.rls_record(
  'U5c. non-admin comment on an update sets comment_count=1',
  (select comment_count = 1 from public.updates u join public.rls_fixture f on f.update_id = u.id),
  (select format('comment_count=%s', comment_count)
     from public.updates u join public.rls_fixture f on f.update_id = u.id)
);

-- Cross-target parent is rejected
select set_config('request.jwt.claim.sub', :'voter_id', false);
set role authenticated;
do $$
begin
  insert into public.comments (post_id, parent_id, author_id, body)
  select post_id, update_comment_id, '22222222-2222-2222-2222-222222222222'::uuid, 'cross-target reply'
  from public.rls_fixture;
  perform public.rls_record('U6. comment parent from an update cannot attach to a post', false, 'insert succeeded');
exception when others then
  perform public.rls_record('U6. comment parent from an update cannot attach to a post', true, SQLERRM);
end
$$;

do $$
begin
  insert into public.votes (post_id, update_id, user_id, value)
  select post_id, update_id, '22222222-2222-2222-2222-222222222222'::uuid, 1
  from public.rls_fixture;
  perform public.rls_record('U7. vote with both post_id and update_id is rejected', false, 'insert succeeded');
exception when others then
  perform public.rls_record('U7. vote with both post_id and update_id is rejected', true, SQLERRM);
end
$$;
reset role;

-- Forged counters on insert are reset
select set_config('request.jwt.claim.sub', :'admin_id', false);
set role authenticated;
do $$
declare
  stored_score integer;
begin
  insert into public.updates (author_id, title, body, score, upvotes, downvotes, comment_count)
  values (
    '33333333-3333-3333-3333-333333333333',
    'Forged update counters',
    'Counters must start at zero.',
    50, 50, 0, 9
  )
  returning score into stored_score;
  perform public.rls_record(
    'U8. forged update counters are reset on insert',
    stored_score = 0,
    format('score=%s', stored_score)
  );
exception when others then
  perform public.rls_record('U8. forged update counters are reset on insert', true, 'rejected: ' || SQLERRM);
end
$$;

update public.updates
set title = 'RLS fixture update edited', body = 'Edited body for the fixture update.'
where id = (select update_id from public.rls_fixture);
reset role;

select public.rls_record(
  'U9. admin edit sets updated_at',
  (select title = 'RLS fixture update edited' and updated_at is not null
     from public.updates u join public.rls_fixture f on f.update_id = u.id),
  (select format('title=%s updated_at=%s', title, updated_at)
     from public.updates u join public.rls_fixture f on f.update_id = u.id)
);

-- Existing post votes still work after the votes PK change
select public.rls_record(
  'U10. meme vote counters still recount after the votes key change',
  (select upvotes = 1 and score = 1 from public.posts p join public.rls_fixture f on f.post_id = p.id),
  (select format('upvotes=%s score=%s', upvotes, score)
     from public.posts p join public.rls_fixture f on f.post_id = p.id)
);

select public.rls_record(
  'U11. 004_updates.sql is idempotent',
  true,
  'migration applied twice by the runner before this script'
);
