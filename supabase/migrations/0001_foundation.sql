create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users on delete cascade,
  level smallint not null default 1 check (level between 1 and 5),
  available_minutes int not null default 45 check (available_minutes > 0),
  timezone text not null default 'UTC',
  currency char(3) not null default 'INR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 1
);
create table public.life_pillars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  version int not null default 1,
  unique (user_id, name),
  unique (id, user_id)
);

create function public.touch_row() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); new.version = old.version + 1; return new; end $$;
create trigger touch before update on public.profiles for each row execute function public.touch_row();
create trigger touch before update on public.life_pillars for each row execute function public.touch_row();

alter table public.profiles enable row level security;
alter table public.life_pillars enable row level security;
create policy own on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy own on public.life_pillars for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.profiles, public.life_pillars from anon;
grant select, insert, update, delete on public.profiles, public.life_pillars to authenticated;

create function public.seed_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id);
  insert into public.life_pillars (user_id, name, sort_order)
  select new.id, n, i from unnest(array['Discipline','Wealth','Health','Career','Communication','Relationships']) with ordinality as t(n, i);
  return new;
end $$;
revoke execute on function public.seed_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.seed_user();
