-- Additive schema for Goals, offline synchronization, reviews, wealth, and optional pillars.
-- Identity is always derived from auth.uid(); all client-accessible tables enforce ownership with RLS.

alter table public.profiles
  add column if not exists available_minutes_weekday integer not null default 45 check (available_minutes_weekday between 10 and 240),
  add column if not exists available_minutes_weekend integer not null default 60 check (available_minutes_weekend between 10 and 240),
  add column if not exists day_start_time time not null default '05:00',
  add column if not exists work_days smallint[] not null default array[1,2,3,4,5]::smallint[],
  add column if not exists theme text not null default 'light' check (theme in ('light','system')),
  add column if not exists wealth_target_amount numeric(18,2) check (wealth_target_amount is null or wealth_target_amount >= 0),
  add column if not exists wealth_target_date date;

alter table public.life_pillars
  add column if not exists slug text,
  add column if not exists enabled boolean not null default true;

update public.life_pillars
set slug = trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g'))
where slug is null;

alter table public.life_pillars alter column slug set not null;
alter table public.life_pillars add constraint life_pillars_user_slug_key unique (user_id, slug);

-- Preserve the existing "Discipline" pillar for current users; add the complete current set.
insert into public.life_pillars (user_id, name, slug, sort_order)
select p.user_id, desired.name, desired.slug, desired.sort_order
from public.profiles p
cross join (values
  ('Wealth','wealth',0),
  ('Career','career',1),
  ('Business','business',2),
  ('Health','health',3),
  ('Communication','communication',4),
  ('Relationships','relationships',5),
  ('Travel','travel',6)
) as desired(name, slug, sort_order)
on conflict (user_id, slug) do nothing;

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pillar_id uuid not null,
  title text not null check (length(trim(title)) between 2 and 100),
  description text not null default '',
  status text not null default 'active' check (status in ('active','paused','completed','archived')),
  priority smallint not null default 3 check (priority between 1 and 5),
  target_date date,
  target_value numeric(18,4) check (target_value is null or target_value > 0),
  progress_value numeric(18,4) check (progress_value is null or progress_value >= 0),
  target_unit text,
  next_action text not null default '',
  next_action_minutes smallint not null default 10 check (next_action_minutes between 5 and 120),
  notes text not null default '',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id),
  foreign key (pillar_id, user_id) references public.life_pillars(id, user_id) on update cascade on delete restrict,
  check (target_value is null or progress_value is null or progress_value <= target_value)
);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null,
  title text not null check (length(trim(title)) between 2 and 100),
  description text not null default '',
  target_date date,
  status text not null default 'pending' check (status in ('pending','completed','cancelled')),
  completed_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id, goal_id),
  foreign key (goal_id, user_id) references public.goals(id, user_id) on update cascade on delete cascade,
  check ((status = 'completed') = (completed_at is not null))
);

create table public.daily_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  local_date date not null,
  timezone text not null,
  available_minutes smallint not null check (available_minutes between 10 and 240),
  reflection text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id),
  unique (user_id, local_date)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id uuid not null,
  goal_id uuid,
  milestone_id uuid,
  template_id text,
  title text not null check (length(trim(title)) between 1 and 100),
  description text not null default '',
  pillar text not null,
  estimated_minutes smallint not null check (estimated_minutes between 5 and 120),
  difficulty smallint not null check (difficulty between 1 and 5),
  scheduled_date date not null,
  status text not null default 'pending' check (status in ('pending','completed','skipped')),
  completed_at timestamptz,
  source text not null check (source in ('rule_engine','user_created','ai_suggestion')),
  manually_edited boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id),
  foreign key (plan_id, user_id) references public.daily_plans(id, user_id) on update cascade on delete cascade,
  foreign key (goal_id, user_id) references public.goals(id, user_id) on update cascade on delete restrict,
  foreign key (milestone_id, user_id, goal_id) references public.milestones(id, user_id, goal_id) on update cascade on delete restrict,
  check ((status = 'completed') = (completed_at is not null))
);

create table public.task_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id uuid not null,
  idempotency_key text not null,
  local_date date not null,
  event_type text not null check (event_type in ('completed','skipped')),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, idempotency_key),
  foreign key (task_id, user_id) references public.tasks(id, user_id) on update cascade on delete cascade
);

create table public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  pillar_id uuid not null,
  title text not null check (length(trim(title)) between 2 and 100),
  target_per_week smallint not null check (target_per_week between 1 and 7),
  scheduled_days smallint[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id),
  foreign key (pillar_id, user_id) references public.life_pillars(id, user_id) on update cascade on delete restrict
);

create table public.habit_logs (
  idempotency_key text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  habit_id uuid not null,
  local_date date not null,
  completed_at timestamptz not null default now(),
  reflection text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, habit_id, local_date),
  foreign key (habit_id, user_id) references public.habits(id, user_id) on update cascade on delete cascade
);

create table public.weekly_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  completion_rate smallint not null check (completion_rate between 0 and 100),
  completed_count integer not null default 0 check (completed_count >= 0),
  eligible_count integer not null default 0 check (eligible_count >= 0),
  missed_count integer not null default 0 check (missed_count >= 0),
  most_consistent_pillar text,
  least_active_pillar text,
  goals_moved uuid[] not null default '{}',
  obstacles text not null default '',
  recommendations jsonb not null default '[]'::jsonb check (jsonb_typeof(recommendations) = 'array'),
  next_week_focus text not null default '',
  generated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id),
  unique (user_id, week_start)
);

create table public.financial_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_type text not null check (entry_type in ('income','expense','savings','investment')),
  amount numeric(18,2) not null check (amount >= 0),
  currency char(3) not null default 'INR',
  category text not null default '',
  description text not null default '',
  occurred_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id)
);

create table public.assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  asset_type text not null check (asset_type in ('cash','property','investment','business','other')),
  currency char(3) not null default 'INR',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id)
);

create table public.asset_valuations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  asset_id uuid not null,
  value numeric(18,2) not null check (value >= 0),
  currency char(3) not null default 'INR',
  valued_on date not null,
  created_at timestamptz not null default now(),
  foreign key (asset_id, user_id) references public.assets(id, user_id) on update cascade on delete cascade,
  unique (asset_id, valued_on)
);

create table public.liabilities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  liability_type text not null check (liability_type in ('loan','credit','mortgage','other')),
  currency char(3) not null default 'INR',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id)
);

create table public.liability_balances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  liability_id uuid not null,
  balance numeric(18,2) not null check (balance >= 0),
  currency char(3) not null default 'INR',
  valued_on date not null,
  created_at timestamptz not null default now(),
  foreign key (liability_id, user_id) references public.liabilities(id, user_id) on update cascade on delete cascade,
  unique (liability_id, valued_on)
);

create table public.net_worth_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  month_start date not null,
  assets_total numeric(18,2) not null,
  liabilities_total numeric(18,2) not null,
  net_worth numeric(18,2) not null,
  currency char(3) not null default 'INR',
  calculated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, month_start)
);

create table public.career_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  current_level smallint not null default 1 check (current_level between 1 and 5),
  target_level smallint check (target_level between 1 and 5),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id)
);

create table public.learning_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  skill_id uuid,
  title text not null,
  minutes smallint not null check (minutes between 1 and 600),
  practiced_on date not null,
  reflection text not null default '',
  created_at timestamptz not null default now(),
  foreign key (skill_id, user_id) references public.career_skills(id, user_id) on update cascade on delete restrict
);

create table public.business_ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(trim(title)) between 2 and 120),
  problem text not null default '',
  target_customer text not null default '',
  status text not null default 'exploring' check (status in ('exploring','validating','building','launched','paused','archived')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  unique (id, user_id)
);

create table public.business_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idea_id uuid,
  activity_type text not null check (activity_type in ('interview','experiment','mvp','revenue','note')),
  title text not null,
  details text not null default '',
  occurred_on date not null,
  amount numeric(18,2),
  currency char(3) not null default 'INR',
  created_at timestamptz not null default now(),
  foreign key (idea_id, user_id) references public.business_ideas(id, user_id) on update cascade on delete restrict
);

create table public.health_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_type text not null check (activity_type in ('walk','workout','mobility','rest','other')),
  minutes smallint not null check (minutes between 1 and 600),
  occurred_on date not null,
  reflection text not null default '',
  created_at timestamptz not null default now()
);

create table public.communication_practice (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic text not null default '',
  minutes smallint not null check (minutes between 1 and 240),
  confidence smallint check (confidence between 1 and 5),
  practiced_on date not null,
  reflection text not null default '',
  created_at timestamptz not null default now()
);

create table public.relationship_intentions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  intention text not null check (length(trim(intention)) between 2 and 160),
  planned_on date,
  completed_at timestamptz,
  private_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);

create table public.travel_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  destination text not null check (length(trim(destination)) between 1 and 120),
  target_date date,
  estimated_budget numeric(18,2) check (estimated_budget is null or estimated_budget >= 0),
  currency char(3) not null default 'INR',
  status text not null default 'wishlist' check (status in ('wishlist','planning','booked','completed','paused')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);

create table public.notification_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  timezone text not null default 'UTC',
  morning_enabled boolean not null default false,
  morning_time time,
  evening_enabled boolean not null default false,
  evening_time time,
  weekly_review_enabled boolean not null default false,
  weekly_review_day smallint check (weekly_review_day between 0 and 6),
  weekly_review_time time,
  push_subscription jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1
);

create table public.ai_recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  review_type text not null check (review_type in ('weekly','monthly','career','business','reflection')),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  status text not null default 'pending' check (status in ('pending','accepted','edited','dismissed')),
  request_hash text not null,
  model text not null,
  input_tokens integer,
  output_tokens integer,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, request_hash)
);

create index goals_user_status_idx on public.goals(user_id, status, priority desc);
create index milestones_user_date_idx on public.milestones(user_id, target_date);
create index tasks_user_date_idx on public.tasks(user_id, scheduled_date);
create index tasks_goal_idx on public.tasks(user_id, goal_id, scheduled_date);
create index task_logs_user_date_idx on public.task_logs(user_id, local_date);
create index habit_logs_user_date_idx on public.habit_logs(user_id, local_date);
create index financial_entries_user_date_idx on public.financial_entries(user_id, occurred_on desc);
create index asset_valuations_user_date_idx on public.asset_valuations(user_id, valued_on desc);
create index liability_balances_user_date_idx on public.liability_balances(user_id, valued_on desc);
create index ai_recommendations_user_created_idx on public.ai_recommendations(user_id, created_at desc);

-- Maintain timestamps and optimistic-concurrency versions on mutable records.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'goals','milestones','daily_plans','tasks','habits','weekly_reviews',
    'financial_entries','assets','liabilities','career_skills','business_ideas',
    'relationship_intentions','travel_plans','notification_settings','ai_recommendations'
  ] loop
    execute format('drop trigger if exists touch_updated_at on public.%I', table_name);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function public.touch_row()', table_name);
  end loop;
end $$;

-- One ownership policy per user-owned relation; nested ownership is also protected by composite foreign keys.
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles','life_pillars','goals','milestones','daily_plans','tasks','task_logs',
    'habits','habit_logs','weekly_reviews','financial_entries','assets','asset_valuations',
    'liabilities','liability_balances','net_worth_snapshots','career_skills','learning_sessions',
    'business_ideas','business_activities','health_activities','communication_practice',
    'relationship_intentions','travel_plans','notification_settings','ai_recommendations'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('drop policy if exists own on public.%I', table_name);
    execute format('drop policy if exists own_data on public.%I', table_name);
    execute format(
      'create policy own_data on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      table_name
    );
    execute format('revoke all on public.%I from anon', table_name);
    execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
  end loop;
end $$;

-- New accounts receive the seven product pillars. Existing users keep their current data and receive missing rows above.
create or replace function public.seed_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict (user_id) do nothing;
  insert into public.life_pillars (user_id, name, slug, sort_order)
  values
    (new.id, 'Wealth', 'wealth', 0),
    (new.id, 'Career', 'career', 1),
    (new.id, 'Business', 'business', 2),
    (new.id, 'Health', 'health', 3),
    (new.id, 'Communication', 'communication', 4),
    (new.id, 'Relationships', 'relationships', 5),
    (new.id, 'Travel', 'travel', 6)
  on conflict (user_id, slug) do nothing;
  return new;
end $$;
revoke execute on function public.seed_user() from public, anon, authenticated;

-- pg_cron scheduling is optional and deployment-specific; web push delivery is not assumed to be exact.
