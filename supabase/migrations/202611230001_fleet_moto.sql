create extension if not exists pgcrypto;

create table public.profiles (
    user_id uuid primary key references auth.users (id) on delete cascade,
    full_name text not null,
    role text not null default 'technician' check (role in ('administrator', 'technician')),
    active boolean not null default false,
    phone text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.clients (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    tax_id text unique,
    email text,
    phone text,
    contact_name text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.stores (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete restrict,
    name text not null,
    address text,
    city text,
    email text,
    phone text,
    contact_name text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.fleets (
    id uuid primary key default gen_random_uuid(),
    client_id uuid not null references public.clients (id) on delete restrict,
    store_id uuid references public.stores (id) on delete set null,
    name text not null,
    code text unique,
    active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.motorcycles (
    id uuid primary key default gen_random_uuid(),
    fleet_id uuid not null references public.fleets (id) on delete restrict,
    plate_number text not null unique,
    vin text unique,
    brand text,
    model text,
    model_year integer check (model_year between 1900 and 2200),
    status text not null default 'active' check (status in ('active', 'maintenance', 'inactive')),
    contact_name text,
    contact_email text,
    contact_phone text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.occurrences (
    id uuid primary key default gen_random_uuid(),
    motorcycle_id uuid not null references public.motorcycles (id) on delete restrict,
    title text not null,
    description text,
    severity text not null default 'medium' check (severity in ('low', 'medium', 'high', 'critical')),
    status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'cancelled')),
    latitude double precision check (latitude between -90 and 90),
    longitude double precision check (longitude between -180 and 180),
    reported_at timestamptz not null default now(),
    created_by uuid default auth.uid() references public.profiles (user_id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (id, motorcycle_id)
);

create table public.technical_teams (
    id uuid primary key default gen_random_uuid(),
    name text not null unique,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.team_members (
    team_id uuid not null references public.technical_teams (id) on delete cascade,
    user_id uuid not null references public.profiles (user_id) on delete cascade,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (team_id, user_id)
);

create table public.mobile_workshops (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    vehicle_plate text,
    active boolean not null default true,
    availability_status text not null default 'available'
        check (availability_status in ('available', 'assigned', 'maintenance', 'inactive')),
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.rounds (
    id uuid primary key default gen_random_uuid(),
    planned_date date not null,
    team_id uuid references public.technical_teams (id) on delete set null,
    mobile_workshop_id uuid references public.mobile_workshops (id) on delete set null,
    status text not null default 'planned' check (status in ('planned', 'in_progress', 'completed', 'cancelled')),
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.round_stops (
    id uuid primary key default gen_random_uuid(),
    round_id uuid not null references public.rounds (id) on delete cascade,
    stop_order integer not null check (stop_order > 0),
    motorcycle_id uuid not null references public.motorcycles (id) on delete restrict,
    occurrence_id uuid references public.occurrences (id) on delete set null,
    notes text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (round_id, stop_order)
);

create table public.interventions (
    id uuid primary key default gen_random_uuid(),
    motorcycle_id uuid not null references public.motorcycles (id) on delete restrict,
    occurrence_id uuid not null,
    assigned_to uuid references public.profiles (user_id) on delete set null,
    performed_by uuid references public.profiles (user_id) on delete set null,
    status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'cancelled')),
    description text not null,
    technical_notes text,
    parts_used text,
    started_at timestamptz not null default now(),
    ended_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (ended_at is null or ended_at >= started_at),
    check (status <> 'completed' or ended_at is not null),
    foreign key (occurrence_id, motorcycle_id)
        references public.occurrences (id, motorcycle_id) on delete restrict
);

create index stores_client_id_idx on public.stores (client_id);
create index fleets_client_id_idx on public.fleets (client_id);
create index fleets_store_id_idx on public.fleets (store_id);
create index motorcycles_fleet_id_idx on public.motorcycles (fleet_id);
create index occurrences_motorcycle_status_idx on public.occurrences (motorcycle_id, status);
create index occurrences_reported_at_idx on public.occurrences (reported_at desc);
create index occurrences_location_idx on public.occurrences (latitude, longitude);
create index team_members_user_id_idx on public.team_members (user_id);
create index rounds_planned_date_idx on public.rounds (planned_date);
create index round_stops_motorcycle_id_idx on public.round_stops (motorcycle_id);
create index interventions_motorcycle_started_idx on public.interventions (motorcycle_id, started_at desc);
create index interventions_occurrence_id_idx on public.interventions (occurrence_id);
create index interventions_status_idx on public.interventions (status);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.profiles
        where user_id = auth.uid() and active
    );
$$;

create or replace function public.is_administrator()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.profiles
        where user_id = auth.uid() and active and role = 'administrator'
    );
$$;

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.profiles (user_id, full_name)
    values (
        new.id,
        coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1))
    )
    on conflict (user_id) do nothing;
    return new;
end;
$$;

create trigger auth_user_profile_created
after insert on auth.users
for each row execute function public.create_profile_for_auth_user();

create or replace function public.protect_profile_permissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is not null and not public.is_administrator() then
        if new.user_id is distinct from old.user_id
            or new.role is distinct from old.role
            or new.active is distinct from old.active then
            raise exception 'Só um administrador pode alterar o perfil ou estado da conta.';
        end if;
    end if;
    return new;
end;
$$;

create trigger protect_profile_permissions
before update on public.profiles
for each row execute function public.protect_profile_permissions();

create or replace function public.resolve_occurrence_after_intervention()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if new.status = 'completed' and new.occurrence_id is not null then
        update public.occurrences
        set status = 'resolved'
        where id = new.occurrence_id and status <> 'resolved';
    end if;
    return new;
end;
$$;

create trigger resolve_occurrence_after_intervention
after insert or update of status, occurrence_id on public.interventions
for each row execute function public.resolve_occurrence_after_intervention();

create or replace function public.normalize_mobile_workshop_availability()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if not new.active then
        new.availability_status = 'inactive';
    elsif new.availability_status = 'inactive' then
        new.availability_status = 'available';
    end if;
    return new;
end;
$$;

create trigger normalize_mobile_workshop_availability
before insert or update of active, availability_status on public.mobile_workshops
for each row execute function public.normalize_mobile_workshop_availability();

create or replace function public.sync_mobile_workshop_availability()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    if tg_op in ('UPDATE', 'DELETE') and old.mobile_workshop_id is not null then
        update public.mobile_workshops workshop
        set availability_status = case
            when not workshop.active then 'inactive'
            when exists (
                select 1 from public.rounds active_round
                where active_round.mobile_workshop_id = workshop.id
                  and active_round.status in ('planned', 'in_progress')
                  and (tg_op <> 'UPDATE' or active_round.id <> old.id)
            ) then 'assigned'
            when workshop.availability_status = 'maintenance' then 'maintenance'
            else 'available'
        end
        where workshop.id = old.mobile_workshop_id;
    end if;

    if tg_op in ('INSERT', 'UPDATE') and new.mobile_workshop_id is not null then
        update public.mobile_workshops workshop
        set availability_status = case
            when not workshop.active then 'inactive'
            when exists (
                select 1 from public.rounds active_round
                where active_round.mobile_workshop_id = workshop.id
                  and active_round.status in ('planned', 'in_progress')
            ) then 'assigned'
            when workshop.availability_status = 'maintenance' then 'maintenance'
            else 'available'
        end
        where workshop.id = new.mobile_workshop_id;
    end if;
    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$$;

create trigger sync_mobile_workshop_availability
after insert or update of mobile_workshop_id, status or delete on public.rounds
for each row execute function public.sync_mobile_workshop_availability();

do $$
declare
    table_name text;
begin
    foreach table_name in array array[
        'clients', 'stores', 'fleets', 'motorcycles', 'occurrences',
        'technical_teams', 'team_members', 'mobile_workshops', 'rounds',
        'round_stops', 'interventions'
    ] loop
        execute format('create trigger %I_set_updated_at before update on public.%I for each row execute function public.set_updated_at()', table_name, table_name);
    end loop;
end;
$$;

alter table public.profiles enable row level security;
create policy profiles_select on public.profiles
    for select to authenticated
    using (public.is_active_user() and (user_id = auth.uid() or public.is_administrator()));
create policy profiles_update on public.profiles
    for update to authenticated
    using (public.is_active_user() and (user_id = auth.uid() or public.is_administrator()))
    with check (public.is_active_user() and (user_id = auth.uid() or public.is_administrator()));
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

do $$
declare
    table_name text;
begin
    foreach table_name in array array[
        'clients', 'stores', 'fleets', 'motorcycles', 'occurrences',
        'technical_teams', 'team_members', 'mobile_workshops', 'rounds',
        'round_stops', 'interventions'
    ] loop
        execute format('alter table public.%I enable row level security', table_name);
        execute format('create policy %I on public.%I for select to authenticated using (public.is_active_user())', table_name || '_select', table_name);
        execute format('create policy %I on public.%I for insert to authenticated with check (public.is_active_user())', table_name || '_insert', table_name);
        execute format('create policy %I on public.%I for update to authenticated using (public.is_active_user()) with check (public.is_active_user())', table_name || '_update', table_name);
        execute format('create policy %I on public.%I for delete to authenticated using (public.is_active_user())', table_name || '_delete', table_name);
        execute format('grant select, insert, update, delete on public.%I to authenticated', table_name);
    end loop;
end;
$$;

create or replace view public.profile_directory as
select user_id, full_name, role
from public.profiles
where active;
revoke all on public.profile_directory from anon, public;
grant select on public.profile_directory to authenticated;

create or replace view public.profile_history_directory as
select user_id, full_name
from public.profiles;
revoke all on public.profile_history_directory from anon, public;
grant select on public.profile_history_directory to authenticated;

create or replace function public.nearby_occurrences(
    p_latitude double precision,
    p_longitude double precision,
    p_radius_km double precision default 10
)
returns table (
    id uuid,
    title text,
    description text,
    motorcycle_id uuid,
    severity text,
    status text,
    reported_at timestamptz,
    latitude double precision,
    longitude double precision,
    distance_km double precision
)
language plpgsql
stable
set search_path = public
as $$
begin
    if p_latitude is null or p_latitude not between -90 and 90
        or p_longitude is null or p_longitude not between -180 and 180
        or p_radius_km is null or p_radius_km <= 0 or p_radius_km > 500 then
        raise exception 'Coordenadas ou raio inválidos.';
    end if;

    return query
    select
        o.id,
        o.title,
        o.description,
        o.motorcycle_id,
        o.severity,
        o.status,
        o.reported_at,
        o.latitude,
        o.longitude,
        6371.0 * 2 * asin(sqrt(least(1.0,
            power(sin(radians(o.latitude - p_latitude) / 2), 2)
            + cos(radians(p_latitude)) * cos(radians(o.latitude))
            * power(sin(radians(o.longitude - p_longitude) / 2), 2)
        ))) as distance_km
    from public.occurrences o
    where o.latitude is not null
      and o.longitude is not null
      and 6371.0 * 2 * asin(sqrt(least(1.0,
            power(sin(radians(o.latitude - p_latitude) / 2), 2)
            + cos(radians(p_latitude)) * cos(radians(o.latitude))
            * power(sin(radians(o.longitude - p_longitude) / 2), 2)
      ))) <= p_radius_km
    order by distance_km;
end;
$$;
grant execute on function public.nearby_occurrences(double precision, double precision, double precision) to authenticated;
