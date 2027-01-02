-- chuurch Updates: admin-authored notes, reused votes/comments, public read.
-- Additive and idempotent on top of 001, 002, and 003.
-- Run after 003 in the Supabase SQL editor or via the Supabase CLI.
-- Do not apply this file to a hosted project without the owner's approval.

-- ---------------------------------------------------------------------------
-- Updates
-- ---------------------------------------------------------------------------
create table if not exists public.updates (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  body text not null check (char_length(trim(body)) between 1 and 4000),
  link_url text,
  link_title text,
  link_image text,
  link_site_name text,
  media_url text,
  mime_type text,
  score integer not null default 0,
  upvotes integer not null default 0,
  downvotes integer not null default 0,
  comment_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint updates_link_url_http check (
    link_url is null
    or link_url ~* '^https?://'
  ),
  constraint updates_video_pair check (
    (media_url is null and mime_type is null)
    or (media_url is not null and mime_type = 'video/mp4')
  )
);

create index if not exists updates_created_at_idx on public.updates (created_at desc);
create index if not exists updates_author_id_idx on public.updates (author_id);

alter table public.updates enable row level security;

-- ---------------------------------------------------------------------------
-- Votes and comments: one target, either a post or an update
-- ---------------------------------------------------------------------------
alter table public.votes add column if not exists id uuid default gen_random_uuid();
update public.votes set id = gen_random_uuid() where id is null;
alter table public.votes alter column id set default gen_random_uuid();
alter table public.votes alter column id set not null;

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conrelid = 'public.votes'::regclass
      and contype = 'p'
      and pg_get_constraintdef(oid) like '%post_id%'
  ) then
    alter table public.votes drop constraint votes_pkey;
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.votes'::regclass
      and contype = 'p'
  ) then
    alter table public.votes add primary key (id);
  end if;
end
$$;

alter table public.votes alter column post_id drop not null;
alter table public.votes add column if not exists update_id uuid references public.updates (id) on delete cascade;

create unique index if not exists votes_post_id_user_id_uidx
  on public.votes (post_id, user_id);
create unique index if not exists votes_update_id_user_id_uidx
  on public.votes (update_id, user_id);
create index if not exists votes_update_id_idx on public.votes (update_id);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.votes'::regclass
      and conname = 'votes_post_id_user_id_key'
  ) then
    alter table public.votes
      add constraint votes_post_id_user_id_key unique using index votes_post_id_user_id_uidx;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.votes'::regclass
      and conname = 'votes_update_id_user_id_key'
  ) then
    alter table public.votes
      add constraint votes_update_id_user_id_key unique using index votes_update_id_user_id_uidx;
  end if;
end
$$;

alter table public.votes drop constraint if exists votes_one_target;
alter table public.votes add constraint votes_one_target check (
  (post_id is not null and update_id is null)
  or (post_id is null and update_id is not null)
);

alter table public.comments alter column post_id drop not null;
alter table public.comments add column if not exists update_id uuid references public.updates (id) on delete cascade;
create index if not exists comments_update_id_idx on public.comments (update_id, created_at);

alter table public.comments drop constraint if exists comments_one_target;
alter table public.comments add constraint comments_one_target check (
  (post_id is not null and update_id is null)
  or (post_id is null and update_id is not null)
);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.update_exists(p_update_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.updates
    where id = p_update_id
  );
$$;

create or replace function public.comment_update_id(p_comment_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select update_id
  from public.comments
  where id = p_comment_id;
$$;

create or replace function public.is_allowed_update_video_url(
  p_media_url text,
  p_author_id uuid,
  p_allow_any_owner boolean default false
)
returns boolean
language plpgsql
immutable
as $$
begin
  if p_media_url is null then
    return true;
  end if;
  return public.is_allowed_meme_media_url(p_media_url, p_author_id, p_allow_any_owner)
    and lower(split_part(split_part(btrim(p_media_url), '?', 1), '#', 1)) like '%.mp4';
end;
$$;

-- ---------------------------------------------------------------------------
-- Counters
-- ---------------------------------------------------------------------------
create or replace function public.refresh_post_votes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_post uuid;
  target_update uuid;
begin
  perform set_config('chuurch.internal_counter_update', 'on', true);
  target_post := coalesce(new.post_id, old.post_id);
  target_update := coalesce(new.update_id, old.update_id);

  if target_post is not null then
    update public.posts
    set
      upvotes = coalesce((select count(*) from public.votes where post_id = target_post and value = 1), 0),
      downvotes = coalesce((select count(*) from public.votes where post_id = target_post and value = -1), 0),
      score = coalesce((select sum(value) from public.votes where post_id = target_post), 0)
    where id = target_post;
  end if;

  if target_update is not null then
    update public.updates
    set
      upvotes = coalesce((select count(*) from public.votes where update_id = target_update and value = 1), 0),
      downvotes = coalesce((select count(*) from public.votes where update_id = target_update and value = -1), 0),
      score = coalesce((select sum(value) from public.votes where update_id = target_update), 0)
    where id = target_update;
  end if;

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
  target_update uuid;
begin
  perform set_config('chuurch.internal_counter_update', 'on', true);
  target_post := coalesce(new.post_id, old.post_id);
  target_update := coalesce(new.update_id, old.update_id);

  if target_post is not null then
    update public.posts
    set comment_count = coalesce((
      select count(*)
      from public.comments
      where post_id = target_post
        and status = 'published'
    ), 0)
    where id = target_post;
  end if;

  if target_update is not null then
    update public.updates
    set comment_count = coalesce((
      select count(*)
      from public.comments
      where update_id = target_update
        and status = 'published'
    ), 0)
    where id = target_update;
  end if;

  perform set_config('chuurch.internal_counter_update', 'off', true);
  return coalesce(new, old);
end;
$$;

create or replace function public.protect_update_columns()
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
    if public.is_end_user_request() then
      new.score := 0;
      new.upvotes := 0;
      new.downvotes := 0;
      new.comment_count := 0;
      new.created_at := now();
      new.updated_at := null;
      new.author_id := auth.uid();
    end if;

    if new.media_url is not null then
      if new.mime_type is distinct from 'video/mp4' then
        raise exception 'updates may only attach an MP4 video';
      end if;
      if not public.is_allowed_update_video_url(
        new.media_url,
        new.author_id,
        public.is_admin() or not public.is_end_user_request()
      ) then
        raise exception 'media_url must point to an MP4 in the memes storage bucket';
      end if;
    end if;

    return new;
  end if;

  if internal_recount then
    return new;
  end if;

  if bypass_client_guards then
    new.author_id := old.author_id;
    new.created_at := old.created_at;
    if new.media_url is not null then
      if new.mime_type is distinct from 'video/mp4' then
        raise exception 'updates may only attach an MP4 video';
      end if;
      if not public.is_allowed_update_video_url(new.media_url, new.author_id, true) then
        raise exception 'media_url must point to an MP4 in the memes storage bucket';
      end if;
    else
      new.mime_type := null;
    end if;
    if new.title is distinct from old.title
      or new.body is distinct from old.body
      or new.link_url is distinct from old.link_url
      or new.link_title is distinct from old.link_title
      or new.link_image is distinct from old.link_image
      or new.link_site_name is distinct from old.link_site_name
      or new.media_url is distinct from old.media_url
      or new.mime_type is distinct from old.mime_type
    then
      new.updated_at := now();
    else
      new.updated_at := old.updated_at;
    end if;
    return new;
  end if;

  raise exception 'Only admins can change updates';
end;
$$;

drop trigger if exists updates_protect_columns on public.updates;
create trigger updates_protect_columns
  before insert or update on public.updates
  for each row execute function public.protect_update_columns();

create or replace function public.protect_comment_columns()
returns trigger
language plpgsql
as $$
declare
  parent_post uuid;
  parent_update uuid;
begin
  if tg_op = 'INSERT' then
    if public.is_end_user_request() and not public.is_admin() then
      new.status := 'published';
      new.created_at := now();
    end if;

    if new.post_id is not null then
      if not public.post_is_published(new.post_id) then
        raise exception 'Comments can only be added to published posts';
      end if;
    elsif new.update_id is not null then
      if not public.update_exists(new.update_id) then
        raise exception 'Comments can only be added to existing updates';
      end if;
    else
      raise exception 'Comments must belong to a post or an update';
    end if;

    if new.parent_id is not null then
      parent_post := public.comment_post_id(new.parent_id);
      parent_update := public.comment_update_id(new.parent_id);

      if new.post_id is not null then
        if parent_post is null or parent_post is distinct from new.post_id then
          raise exception 'Parent comment must belong to the same post';
        end if;
      elsif parent_update is null or parent_update is distinct from new.update_id then
        raise exception 'Parent comment must belong to the same update';
      end if;
    end if;

    return new;
  end if;

  if public.is_admin() or not public.is_end_user_request() then
    return new;
  end if;

  new.post_id := old.post_id;
  new.update_id := old.update_id;
  new.parent_id := old.parent_id;
  new.author_id := old.author_id;
  new.created_at := old.created_at;

  if new.status is distinct from old.status then
    raise exception 'Only admins can change comment status';
  end if;

  return new;
end;
$$;

create or replace function public.enforce_vote_on_published_post()
returns trigger
language plpgsql
as $$
begin
  if new.post_id is not null then
    if not public.post_is_published(new.post_id) then
      raise exception 'Votes can only be cast on published posts';
    end if;
  elsif new.update_id is not null then
    if not public.update_exists(new.update_id) then
      raise exception 'Votes can only be cast on existing updates';
    end if;
  else
    raise exception 'Votes must belong to a post or an update';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
drop policy if exists "Updates are readable by everyone" on public.updates;
create policy "Updates are readable by everyone"
  on public.updates for select
  using (true);

drop policy if exists "Admins can insert updates" on public.updates;
create policy "Admins can insert updates"
  on public.updates for insert
  to authenticated
  with check (
    (select public.is_admin())
    and author_id = (select auth.uid())
    and score = 0
    and upvotes = 0
    and downvotes = 0
    and comment_count = 0
  );

drop policy if exists "Admins can update updates" on public.updates;
create policy "Admins can update updates"
  on public.updates for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Admins can delete updates" on public.updates;
create policy "Admins can delete updates"
  on public.updates for delete
  to authenticated
  using ((select public.is_admin()));

drop policy if exists "Authenticated users can insert votes" on public.votes;
create policy "Authenticated users can insert votes"
  on public.votes for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      (post_id is not null and update_id is null and public.post_is_published(post_id))
      or (update_id is not null and post_id is null and public.update_exists(update_id))
    )
  );

drop policy if exists "Users can update their own votes" on public.votes;
create policy "Users can update their own votes"
  on public.votes for update
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      (post_id is not null and update_id is null and public.post_is_published(post_id))
      or (update_id is not null and post_id is null and public.update_exists(update_id))
    )
  );

drop policy if exists "Authenticated users can insert comments" on public.comments;
create policy "Authenticated users can insert comments"
  on public.comments for insert
  to authenticated
  with check (
    author_id = (select auth.uid())
    and (
      (post_id is not null and update_id is null and public.post_is_published(post_id))
      or (update_id is not null and post_id is null and public.update_exists(update_id))
    )
  );

grant select on public.updates to anon, authenticated;
grant insert, update, delete on public.updates to authenticated;
grant execute on function public.update_exists(uuid) to anon, authenticated;
grant execute on function public.comment_update_id(uuid) to anon, authenticated;
grant execute on function public.is_allowed_update_video_url(text, uuid, boolean) to anon, authenticated;
