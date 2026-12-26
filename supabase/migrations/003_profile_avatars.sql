-- chuurch optional profile pictures
-- Additive and idempotent on top of 001_initial_schema.sql and 002_production_rls.sql.
-- Run after 002 in the Supabase SQL editor or via the Supabase CLI.

-- ---------------------------------------------------------------------------
-- Profiles: optional avatar_url
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists avatar_url text;

create or replace function public.avatar_storage_object_path(p_avatar_url text)
returns text
language plpgsql
immutable
as $$
declare
  cleaned text;
  marker text := '/storage/v1/object/public/avatars/';
  idx integer;
  object_path text;
begin
  if p_avatar_url is null then
    return null;
  end if;

  cleaned := btrim(p_avatar_url);
  cleaned := split_part(split_part(cleaned, '?', 1), '#', 1);

  if cleaned ~* '^https?://' then
    idx := position(marker in cleaned);
    if idx = 0 then
      return null;
    end if;
    object_path := substr(cleaned, idx + char_length(marker));
  elsif cleaned like '/storage/v1/object/public/avatars/%' then
    object_path := substr(cleaned, char_length('/storage/v1/object/public/avatars/') + 1);
  elsif cleaned like 'storage/v1/object/public/avatars/%' then
    object_path := substr(cleaned, char_length('storage/v1/object/public/avatars/') + 1);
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

-- Freeze identity columns so a signed-in user can update display_name / avatar_url
-- without escalating role or forging handle.
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
as $$
declare
  avatar_path text;
begin
  if tg_op <> 'UPDATE' then
    return new;
  end if;

  if public.is_admin() or not public.is_end_user_request() then
    return new;
  end if;

  new.id := old.id;
  new.handle := old.handle;
  new.role := old.role;
  new.created_at := old.created_at;

  if new.display_name is null or btrim(new.display_name) = '' then
    new.display_name := old.display_name;
  else
    new.display_name := left(btrim(new.display_name), 80);
  end if;

  if new.avatar_url is not null then
    new.avatar_url := nullif(btrim(new.avatar_url), '');
  end if;

  if new.avatar_url is not null then
    avatar_path := public.avatar_storage_object_path(new.avatar_url);
    if avatar_path is null or split_part(avatar_path, '/', 1) is distinct from new.id::text then
      raise exception 'avatar_url must point to the caller''s avatars storage object';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_protect_columns on public.profiles;
create trigger profiles_protect_columns
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and handle = (select p.handle from public.profiles p where p.id = auth.uid())
  );

grant execute on function public.protect_profile_columns() to authenticated;
grant execute on function public.avatar_storage_object_path(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage bucket: avatars
-- Public read. Authenticated users may write only inside avatars/<uid>/.
-- Fail closed when object size metadata is missing or outside 1..2 MiB.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

alter table storage.objects enable row level security;

drop policy if exists "Public read avatars" on storage.objects;
create policy "Public read avatars"
  on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "Users can upload own avatars" on storage.objects;
create policy "Users can upload own avatars"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
    and coalesce((metadata ->> 'size')::bigint, 0) between 1 and 2097152
  );

drop policy if exists "Users can update own avatars" on storage.objects;
create policy "Users can update own avatars"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
    and coalesce((metadata ->> 'size')::bigint, 0) between 1 and 2097152
  );

drop policy if exists "Users can delete own avatars" on storage.objects;
create policy "Users can delete own avatars"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
