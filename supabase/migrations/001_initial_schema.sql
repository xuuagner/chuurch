-- chuurch Phase 1 schema
-- Run this in the Supabase SQL editor or via the Supabase CLI.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text not null unique,
  display_name text not null,
  role text not null default 'user' check (role in ('user', 'admin')),
  created_at timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);

-- ---------------------------------------------------------------------------
-- Posts
-- ---------------------------------------------------------------------------
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  media_url text not null,
  media_type text not null check (media_type in ('image', 'video')),
  mime_type text not null,
  tag text not null check (tag in ('Classic', 'Video', 'Gaming', 'Tech', 'Chaos', 'Archive')),
  score integer not null default 0,
  upvotes integer not null default 0,
  downvotes integer not null default 0,
  comment_count integer not null default 0,
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now()
);

create index if not exists posts_created_at_idx on public.posts (created_at desc);
create index if not exists posts_score_idx on public.posts (score desc);
create index if not exists posts_tag_idx on public.posts (tag);
create index if not exists posts_status_idx on public.posts (status);
create index if not exists posts_author_id_idx on public.posts (author_id);

-- ---------------------------------------------------------------------------
-- Votes
-- ---------------------------------------------------------------------------
create table if not exists public.votes (
  post_id uuid not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  value smallint not null check (value in (1, -1)),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create index if not exists votes_user_id_idx on public.votes (user_id);

-- ---------------------------------------------------------------------------
-- Comments
-- ---------------------------------------------------------------------------
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  parent_id uuid references public.comments (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  status text not null default 'published' check (status in ('published', 'hidden')),
  created_at timestamptz not null default now()
);

create index if not exists comments_post_id_idx on public.comments (post_id, created_at);
create index if not exists comments_parent_id_idx on public.comments (parent_id);
create index if not exists comments_author_id_idx on public.comments (author_id);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_handle text;
  candidate text;
  suffix integer := 0;
begin
  base_handle := lower(regexp_replace(split_part(coalesce(new.email, 'user'), '@', 1), '[^a-z0-9_]', '', 'g'));
  if base_handle is null or base_handle = '' then
    base_handle := 'user';
  end if;

  candidate := left(base_handle, 24);
  while exists (select 1 from public.profiles where handle = candidate) loop
    suffix := suffix + 1;
    candidate := left(base_handle, 20) || suffix::text;
  end loop;

  insert into public.profiles (id, handle, display_name, role)
  values (
    new.id,
    candidate,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), candidate),
    'user'
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep vote counters in sync after insert / update / delete.
create or replace function public.refresh_post_votes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_post uuid;
begin
  target_post := coalesce(new.post_id, old.post_id);

  update public.posts
  set
    upvotes = coalesce((select count(*) from public.votes where post_id = target_post and value = 1), 0),
    downvotes = coalesce((select count(*) from public.votes where post_id = target_post and value = -1), 0),
    score = coalesce((select sum(value) from public.votes where post_id = target_post), 0)
  where id = target_post;

  return coalesce(new, old);
end;
$$;

drop trigger if exists votes_refresh_post on public.votes;
create trigger votes_refresh_post
  after insert or update or delete on public.votes
  for each row execute function public.refresh_post_votes();

-- Keep comment_count in sync with published comments.
create or replace function public.refresh_post_comment_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_post uuid;
begin
  target_post := coalesce(new.post_id, old.post_id);

  update public.posts
  set comment_count = coalesce((
    select count(*)
    from public.comments
    where post_id = target_post
      and status = 'published'
  ), 0)
  where id = target_post;

  return coalesce(new, old);
end;
$$;

drop trigger if exists comments_refresh_post on public.comments;
create trigger comments_refresh_post
  after insert or update or delete on public.comments
  for each row execute function public.refresh_post_comment_count();

-- Prevent non-admins from changing privileged post columns except through votes/comments.
create or replace function public.protect_post_counters()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and not public.is_admin() then
    new.score := old.score;
    new.upvotes := old.upvotes;
    new.downvotes := old.downvotes;
    new.comment_count := old.comment_count;
    new.author_id := old.author_id;
    if new.status is distinct from old.status and old.author_id <> auth.uid() then
      raise exception 'Only the author or an admin can change post status';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists posts_protect_counters on public.posts;
create trigger posts_protect_counters
  before update on public.posts
  for each row execute function public.protect_post_counters();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.posts enable row level security;
alter table public.votes enable row level security;
alter table public.comments enable row level security;

drop policy if exists "Profiles are readable by everyone" on public.profiles;
create policy "Profiles are readable by everyone"
  on public.profiles for select
  using (true);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "Published posts are readable" on public.posts;
create policy "Published posts are readable"
  on public.posts for select
  using (
    status = 'published'
    or author_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "Authenticated users can insert posts" on public.posts;
create policy "Authenticated users can insert posts"
  on public.posts for insert
  to authenticated
  with check (author_id = auth.uid());

drop policy if exists "Authors and admins can update posts" on public.posts;
create policy "Authors and admins can update posts"
  on public.posts for update
  using (author_id = auth.uid() or public.is_admin())
  with check (author_id = auth.uid() or public.is_admin());

drop policy if exists "Authors and admins can delete posts" on public.posts;
create policy "Authors and admins can delete posts"
  on public.posts for delete
  using (author_id = auth.uid() or public.is_admin());

drop policy if exists "Users can read their own votes" on public.votes;
create policy "Users can read their own votes"
  on public.votes for select
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists "Authenticated users can insert votes" on public.votes;
create policy "Authenticated users can insert votes"
  on public.votes for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "Users can update their own votes" on public.votes;
create policy "Users can update their own votes"
  on public.votes for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "Users can delete their own votes" on public.votes;
create policy "Users can delete their own votes"
  on public.votes for delete
  using (user_id = auth.uid());

drop policy if exists "Published comments are readable" on public.comments;
create policy "Published comments are readable"
  on public.comments for select
  using (
    status = 'published'
    or author_id = auth.uid()
    or public.is_admin()
  );

drop policy if exists "Authenticated users can insert comments" on public.comments;
create policy "Authenticated users can insert comments"
  on public.comments for insert
  to authenticated
  with check (author_id = auth.uid());

drop policy if exists "Authors and admins can update comments" on public.comments;
create policy "Authors and admins can update comments"
  on public.comments for update
  using (author_id = auth.uid() or public.is_admin())
  with check (author_id = auth.uid() or public.is_admin());

drop policy if exists "Authors and admins can delete comments" on public.comments;
create policy "Authors and admins can delete comments"
  on public.comments for delete
  using (author_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- Storage bucket: memes
-- Public read. Authenticated upload. MIME allowlist + size caps.
-- Bucket file_size_limit is 25 MB (the video cap). Image 10 MB is enforced
-- by policy using object metadata when present, and by the client.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'memes',
  'memes',
  true,
  26214400,
  array['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read memes" on storage.objects;
create policy "Public read memes"
  on storage.objects for select
  using (bucket_id = 'memes');

drop policy if exists "Authenticated users can upload memes" on storage.objects;
create policy "Authenticated users can upload memes"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'memes'
    and (storage.foldername(name))[1] = auth.uid()::text
    and (
      (
        lower(storage.extension(name)) in ('jpg', 'jpeg', 'png', 'gif', 'webp')
        and coalesce((metadata ->> 'size')::bigint, 0) <= 10485760
      )
      or (
        lower(storage.extension(name)) = 'mp4'
        and coalesce((metadata ->> 'size')::bigint, 0) <= 26214400
      )
    )
  );

drop policy if exists "Owners and admins can update meme objects" on storage.objects;
create policy "Owners and admins can update meme objects"
  on storage.objects for update
  using (
    bucket_id = 'memes'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "Owners and admins can delete meme objects" on storage.objects;
create policy "Owners and admins can delete meme objects"
  on storage.objects for delete
  using (
    bucket_id = 'memes'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.posts, public.comments to anon, authenticated;
grant select, insert, update, delete on public.votes to authenticated;
grant insert, update, delete on public.posts, public.comments to authenticated;
grant update on public.profiles to authenticated;
grant execute on function public.is_admin() to anon, authenticated;
