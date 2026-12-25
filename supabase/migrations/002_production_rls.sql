-- chuurch production RLS hardening
-- Additive and idempotent on top of 001_initial_schema.sql.
-- Run after 001 in the Supabase SQL editor or via the Supabase CLI.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_end_user_request()
returns boolean
language sql
stable
as $$
  select current_user in ('authenticated', 'anon');
$$;

create or replace function public.is_allowed_meme_mime(p_mime text, p_media_type text)
returns boolean
language sql
immutable
as $$
  select
    (
      p_media_type = 'image'
      and p_mime in ('image/jpeg', 'image/png', 'image/gif', 'image/webp')
    )
    or (
      p_media_type = 'video'
      and p_mime = 'video/mp4'
    );
$$;

create or replace function public.meme_storage_object_path(p_media_url text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text;
  marker text := '/storage/v1/object/public/memes/';
  idx integer;
  object_path text;
begin
  if p_media_url is null then
    return null;
  end if;

  cleaned := btrim(p_media_url);
  cleaned := split_part(split_part(cleaned, '?', 1), '#', 1);

  if cleaned ~* '^https?://' then
    idx := position(marker in cleaned);
    if idx = 0 then
      return null;
    end if;
    object_path := substr(cleaned, idx + char_length(marker));
  elsif cleaned like '/storage/v1/object/public/memes/%' then
    object_path := substr(cleaned, char_length('/storage/v1/object/public/memes/') + 1);
  elsif cleaned like 'storage/v1/object/public/memes/%' then
    object_path := substr(cleaned, char_length('storage/v1/object/public/memes/') + 1);
  else
    return null;
  end if;

  if object_path is null or object_path = '' then
    return null;
  end if;
  if object_path like '%..%' or object_path like '/%' or object_path like '%\%' then
    return null;
  end if;

  return object_path;
end;
$$;

create or replace function public.is_allowed_meme_media_url(
  p_media_url text,
  p_author_id uuid,
  p_allow_any_owner boolean default false
)
returns boolean
language plpgsql
immutable
as $$
declare
  object_path text;
begin
  object_path := public.meme_storage_object_path(p_media_url);
  if object_path is null then
    return false;
  end if;
  if p_allow_any_owner then
    return true;
  end if;
  return split_part(object_path, '/', 1) = p_author_id::text;
end;
$$;

create or replace function public.storage_metadata_size_bytes(p_metadata jsonb)
returns bigint
language plpgsql
immutable
as $$
declare
  raw text;
begin
  if p_metadata is null then
    return null;
  end if;

  raw := nullif(p_metadata ->> 'size', '');
  if raw is not null and raw ~ '^[0-9]+$' then
    return raw::bigint;
  end if;

  raw := nullif(p_metadata ->> 'contentLength', '');
  if raw is not null and raw ~ '^[0-9]+$' then
    return raw::bigint;
  end if;

  return null;
end;
$$;

create or replace function public.post_is_published(p_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.posts
    where id = p_post_id
      and status = 'published'
  );
$$;

create or replace function public.comment_post_id(p_comment_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select post_id
  from public.comments
  where id = p_comment_id;
$$;

-- ---------------------------------------------------------------------------
-- Counter recounts: mark the nested posts UPDATE as an internal recount so
-- protect_post_counters does not revert vote/comment totals for ordinary users.
-- ---------------------------------------------------------------------------
create or replace function public.refresh_post_votes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_post uuid;
begin
  perform set_config('chuurch.internal_counter_update', 'on', true);
  target_post := coalesce(new.post_id, old.post_id);

  update public.posts
  set
    upvotes = coalesce((select count(*) from public.votes where post_id = target_post and value = 1), 0),
    downvotes = coalesce((select count(*) from public.votes where post_id = target_post and value = -1), 0),
    score = coalesce((select sum(value) from public.votes where post_id = target_post), 0)
  where id = target_post;

  perform set_config('chuurch.internal_counter_update', 'off', true);
  return coalesce(new, old);
end;
$$;

create or replace function public.refresh_post_comment_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_post uuid;
begin
  perform set_config('chuurch.internal_counter_update', 'on', true);
  target_post := coalesce(new.post_id, old.post_id);

  update public.posts
  set comment_count = coalesce((
    select count(*)
    from public.comments
    where post_id = target_post
      and status = 'published'
  ), 0)
  where id = target_post;

  perform set_config('chuurch.internal_counter_update', 'off', true);
  return coalesce(new, old);
end;
$$;

-- ---------------------------------------------------------------------------
-- Posts: block forged inserts and freeze privileged columns after publish
-- ---------------------------------------------------------------------------
create or replace function public.protect_post_counters()
returns trigger
language plpgsql
as $$
declare
  internal_recount boolean;
  bypass_client_guards boolean;
begin
  internal_recount :=
    tg_op = 'UPDATE'
    and pg_trigger_depth() > 1
    and current_setting('chuurch.internal_counter_update', true) = 'on';

  bypass_client_guards := public.is_admin() or not public.is_end_user_request();

  if tg_op = 'INSERT' then
    if public.is_end_user_request() and not public.is_admin() then
      new.score := 0;
      new.upvotes := 0;
      new.downvotes := 0;
      new.comment_count := 0;
      new.status := 'published';
      new.created_at := now();
    end if;

    if not public.is_allowed_meme_mime(new.mime_type, new.media_type) then
      raise exception 'mime_type must be an allowed image or MP4 type matching media_type';
    end if;

    if not public.is_allowed_meme_media_url(
      new.media_url,
      new.author_id,
      public.is_admin() or not public.is_end_user_request()
    ) then
      raise exception 'media_url must point to the memes storage bucket';
    end if;

    return new;
  end if;

  if internal_recount then
    return new;
  end if;

  if bypass_client_guards then
    if tg_op = 'UPDATE' and (
      new.mime_type is distinct from old.mime_type
      or new.media_type is distinct from old.media_type
      or new.media_url is distinct from old.media_url
    ) then
      if not public.is_allowed_meme_mime(new.mime_type, new.media_type) then
        raise exception 'mime_type must be an allowed image or MP4 type matching media_type';
      end if;
      if not public.is_allowed_meme_media_url(new.media_url, new.author_id, true) then
        raise exception 'media_url must point to the memes storage bucket';
      end if;
    end if;
    return new;
  end if;

  new.score := old.score;
  new.upvotes := old.upvotes;
  new.downvotes := old.downvotes;
  new.comment_count := old.comment_count;
  new.author_id := old.author_id;
  new.media_url := old.media_url;
  new.media_type := old.media_type;
  new.mime_type := old.mime_type;
  new.created_at := old.created_at;

  if new.status is distinct from old.status then
    raise exception 'Only admins can change post status';
  end if;

  return new;
end;
$$;

drop trigger if exists posts_protect_counters on public.posts;
create trigger posts_protect_counters
  before insert or update on public.posts
  for each row execute function public.protect_post_counters();

-- ---------------------------------------------------------------------------
-- Comments: freeze identity/moderation columns and enforce parent/post rules
-- ---------------------------------------------------------------------------
create or replace function public.protect_comment_columns()
returns trigger
language plpgsql
as $$
declare
  parent_post uuid;
begin
  if tg_op = 'INSERT' then
    if public.is_end_user_request() and not public.is_admin() then
      new.status := 'published';
      new.created_at := now();
    end if;

    if not public.post_is_published(new.post_id) then
      raise exception 'Comments can only be added to published posts';
    end if;

    if new.parent_id is not null then
      parent_post := public.comment_post_id(new.parent_id);

      if parent_post is null or parent_post is distinct from new.post_id then
        raise exception 'Parent comment must belong to the same post';
      end if;
    end if;

    return new;
  end if;

  if public.is_admin() or not public.is_end_user_request() then
    return new;
  end if;

  new.post_id := old.post_id;
  new.parent_id := old.parent_id;
  new.author_id := old.author_id;
  new.created_at := old.created_at;

  if new.status is distinct from old.status then
    raise exception 'Only admins can change comment status';
  end if;

  return new;
end;
$$;

drop trigger if exists comments_protect_columns on public.comments;
create trigger comments_protect_columns
  before insert or update on public.comments
  for each row execute function public.protect_comment_columns();

-- ---------------------------------------------------------------------------
-- Votes: only published posts can receive or change a vote
-- ---------------------------------------------------------------------------
create or replace function public.enforce_vote_on_published_post()
returns trigger
language plpgsql
as $$
begin
  if not public.post_is_published(new.post_id) then
    raise exception 'Votes can only be cast on published posts';
  end if;
  return new;
end;
$$;

drop trigger if exists votes_enforce_published_post on public.votes;
create trigger votes_enforce_published_post
  before insert or update on public.votes
  for each row execute function public.enforce_vote_on_published_post();

-- ---------------------------------------------------------------------------
-- Composite feed indexes
-- ---------------------------------------------------------------------------
create index if not exists posts_status_created_at_idx
  on public.posts (status, created_at desc);
create index if not exists posts_status_score_created_at_idx
  on public.posts (status, score desc, created_at desc);
create index if not exists posts_status_tag_created_at_idx
  on public.posts (status, tag, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS policy tightening
-- ---------------------------------------------------------------------------
drop policy if exists "Authenticated users can insert posts" on public.posts;
create policy "Authenticated users can insert posts"
  on public.posts for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and status = 'published'
    and score = 0
    and upvotes = 0
    and downvotes = 0
    and comment_count = 0
  );

drop policy if exists "Authenticated users can insert votes" on public.votes;
create policy "Authenticated users can insert votes"
  on public.votes for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and public.post_is_published(post_id)
  );

drop policy if exists "Users can update their own votes" on public.votes;
create policy "Users can update their own votes"
  on public.votes for update
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and public.post_is_published(post_id)
  );

drop policy if exists "Authenticated users can insert comments" on public.comments;
create policy "Authenticated users can insert comments"
  on public.comments for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and public.post_is_published(post_id)
  );

-- ---------------------------------------------------------------------------
-- Storage: fail closed when object size metadata is missing
-- ---------------------------------------------------------------------------
alter table storage.objects enable row level security;

drop policy if exists "Authenticated users can upload memes" on storage.objects;
create policy "Authenticated users can upload memes"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'memes'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.storage_metadata_size_bytes(metadata) is not null
    and (
      (
        lower(storage.extension(name)) in ('jpg', 'jpeg', 'png', 'gif', 'webp')
        and public.storage_metadata_size_bytes(metadata) <= 10485760
      )
      or (
        lower(storage.extension(name)) = 'mp4'
        and public.storage_metadata_size_bytes(metadata) <= 26214400
      )
    )
  );

grant execute on function public.is_end_user_request() to anon, authenticated;
grant execute on function public.is_allowed_meme_mime(text, text) to anon, authenticated;
grant execute on function public.meme_storage_object_path(text) to anon, authenticated;
grant execute on function public.is_allowed_meme_media_url(text, uuid, boolean) to anon, authenticated;
grant execute on function public.storage_metadata_size_bytes(jsonb) to anon, authenticated;
grant execute on function public.post_is_published(uuid) to anon, authenticated;
grant execute on function public.comment_post_id(uuid) to anon, authenticated;
