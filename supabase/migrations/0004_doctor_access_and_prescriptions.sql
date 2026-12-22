-- Patient-authorized, one-time doctor access codes and linked prescriptions.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('patient', 'caregiver', 'doctor'));

create table if not exists public.doctors (
  id uuid primary key references auth.users (id) on delete cascade,
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  phone text not null default '',
  clinic_name text not null default '',
  registration_no text not null default '',
  specialization text not null default 'General Medicine',
  constraint doctors_id_matches_user check (id = user_id)
);

alter table public.doctors enable row level security;
create policy "doctors: owner all" on public.doctors
  for all using (
    auth.uid() = user_id
    and exists (select 1 from public.profiles p where p.id = user_id and p.role = 'doctor')
  )
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.profiles p where p.id = user_id and p.role = 'doctor')
  );
insert into public.doctors (id, user_id, full_name, email)
select p.id, p.id, p.full_name, p.email
from public.profiles p
where p.role = 'doctor'
on conflict (id) do nothing;

create table if not exists public.patient_access_codes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.profiles (id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null,
  used boolean not null default false,
  used_by_doctor_id uuid null references public.doctors (id) on delete set null,
  sent_to text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists patient_access_codes_patient_idx on public.patient_access_codes (patient_id, created_at desc);
alter table public.patient_access_codes enable row level security;

create table if not exists public.doctor_patient_links (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors (id) on delete cascade,
  patient_id uuid not null references public.profiles (id) on delete cascade,
  linked_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'revoked')),
  unique (doctor_id, patient_id)
);
alter table public.doctor_patient_links enable row level security;
create policy "doctor links: patient or linked doctor read" on public.doctor_patient_links
  for select using (
    auth.uid() = patient_id
    or exists (select 1 from public.doctors d where d.id = doctor_id and d.user_id = auth.uid())
  );

create table if not exists public.doctor_prescriptions (
  id uuid primary key default gen_random_uuid(),
  doctor_id uuid not null references public.doctors (id) on delete cascade,
  patient_id uuid not null references public.profiles (id) on delete cascade,
  diagnosis text not null default '',
  advice text not null default '',
  food_advice text not null default '',
  follow_up_date date null,
  follow_up_time text null,
  follow_up_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists doctor_prescriptions_patient_idx on public.doctor_prescriptions (patient_id, created_at desc);
alter table public.doctor_prescriptions enable row level security;
create policy "doctor prescriptions: patient or linked doctor read" on public.doctor_prescriptions
  for select using (
    auth.uid() = patient_id
    or exists (
      select 1
      from public.doctors d
      join public.doctor_patient_links l on l.doctor_id = d.id
      where d.id = doctor_prescriptions.doctor_id and d.user_id = auth.uid()
        and l.patient_id = doctor_prescriptions.patient_id and l.status = 'active'
    )
  );

create table if not exists public.prescription_items (
  id uuid primary key default gen_random_uuid(),
  prescription_id uuid not null references public.doctor_prescriptions (id) on delete cascade,
  medicine_name text not null,
  strength text not null default '',
  form text not null default 'Tablet',
  dose text not null default '1',
  frequency_per_day integer not null default 1 check (frequency_per_day > 0),
  times text[] not null default '{}',
  food_timing text not null default 'after_food'
    check (food_timing in ('before_food', 'with_food', 'after_food', 'anytime')),
  food_instructions text not null default '',
  duration_days integer null check (duration_days is null or duration_days > 0),
  instructions text not null default '',
  start_date date not null default current_date,
  taken_log jsonb not null default '{}'::jsonb
);
alter table public.prescription_items enable row level security;
create policy "prescription items: patient or linked doctor read" on public.prescription_items
  for select using (
    exists (
      select 1 from public.doctor_prescriptions p
      where p.id = prescription_id
        and (
          p.patient_id = auth.uid()
          or exists (
            select 1
            from public.doctors d
            join public.doctor_patient_links l on l.doctor_id = d.id
            where d.id = p.doctor_id and d.user_id = auth.uid()
              and l.patient_id = p.patient_id and l.status = 'active'
          )
        )
    )
  );

create or replace function public.generate_patient_access_code()
returns table (code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_patient_id uuid;
  v_code text;
  v_expires_at timestamptz := now() + interval '10 minutes';
  v_attempt integer;
begin
  select p.id into v_patient_id
  from public.profiles p
  where p.id = auth.uid() and p.role = 'patient'
  for update;
  if v_patient_id is null then
    raise exception 'Patient account required.';
  end if;

  update public.patient_access_codes c set used = true
  where c.patient_id = v_patient_id and not c.used;

  for v_attempt in 1..5 loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    exit when not exists (select 1 from public.patient_access_codes c where c.code = v_code);
    v_code := null;
  end loop;
  if v_code is null then raise exception 'Could not generate a unique access code.'; end if;

  insert into public.patient_access_codes (patient_id, code, expires_at, sent_to)
  values (v_patient_id, v_code, v_expires_at, coalesce(auth.jwt() ->> 'email', ''));
  return query select v_code, v_expires_at;
end;
$$;

create or replace function public.link_patient_by_code(p_code text)
returns public.doctor_patient_links
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_doctor_id uuid;
  v_access public.patient_access_codes%rowtype;
  v_link public.doctor_patient_links%rowtype;
begin
  select d.id into v_doctor_id
  from public.doctors d
  join public.profiles p on p.id = d.user_id
  where d.user_id = auth.uid() and p.role = 'doctor';
  if v_doctor_id is null then raise exception 'Doctor account setup is incomplete.'; end if;

  select c.* into v_access
  from public.patient_access_codes c
  where c.code = upper(trim(p_code))
    and not c.used
    and c.expires_at > now()
  for update;
  if not found then raise exception 'Invalid or expired access code.'; end if;

  insert into public.doctor_patient_links (doctor_id, patient_id, linked_at, status)
  values (v_doctor_id, v_access.patient_id, now(), 'active')
  on conflict (doctor_id, patient_id) do update
    set linked_at = excluded.linked_at, status = 'active'
  returning * into v_link;

  update public.patient_access_codes
    set used = true, used_by_doctor_id = v_doctor_id
    where id = v_access.id;
  return v_link;
end;
$$;

create or replace function public.list_doctor_links()
returns table (
  id uuid, doctor_id uuid, patient_id uuid, linked_at timestamptz,
  status text, patient_name text, patient_email text
)
language sql
security definer
set search_path = public, pg_temp
as $$
  select l.id, l.doctor_id, l.patient_id, l.linked_at, l.status,
         p.full_name, p.email
  from public.doctor_patient_links l
  join public.doctors d on d.id = l.doctor_id
  join public.profiles p on p.id = l.patient_id
  where d.user_id = auth.uid() and l.status = 'active'
  order by l.linked_at desc;
$$;

create or replace function public.create_doctor_prescription(p_prescription jsonb, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_doctor_id uuid;
  v_patient_id uuid;
  v_item jsonb;
begin
  select d.id into v_doctor_id
  from public.doctors d
  join public.profiles p on p.id = d.user_id
  where d.user_id = auth.uid() and p.role = 'doctor';
  if v_doctor_id is null then raise exception 'Doctor account setup is incomplete.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Prescription medicines must be a list.';
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one medicine to the prescription.';
  end if;
  v_patient_id := (p_prescription ->> 'patient_id')::uuid;
  if not exists (
    select 1 from public.doctor_patient_links l
    where l.doctor_id = v_doctor_id and l.patient_id = v_patient_id and l.status = 'active'
  ) then raise exception 'You must link this patient before creating a prescription.'; end if;

  insert into public.doctor_prescriptions (
    id, doctor_id, patient_id, diagnosis, advice, food_advice,
    follow_up_date, follow_up_time, follow_up_notes
  ) values (
    (p_prescription ->> 'id')::uuid, v_doctor_id, v_patient_id,
    coalesce(p_prescription ->> 'diagnosis', ''),
    coalesce(p_prescription ->> 'advice', ''),
    coalesce(p_prescription ->> 'food_advice', ''),
    nullif(p_prescription ->> 'follow_up_date', '')::date,
    nullif(p_prescription ->> 'follow_up_time', ''),
    coalesce(p_prescription ->> 'follow_up_notes', '')
  );

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    if v_item ? 'times' and jsonb_typeof(v_item -> 'times') <> 'array' then
      raise exception 'Medicine times must be a list.';
    end if;
    if (v_item ->> 'prescription_id')::uuid <> (p_prescription ->> 'id')::uuid then
      raise exception 'Prescription items must belong to this prescription.';
    end if;
    insert into public.prescription_items (
      id, prescription_id, medicine_name, strength, form, dose,
      frequency_per_day, times, food_timing, food_instructions,
      duration_days, instructions, start_date
    ) values (
      (v_item ->> 'id')::uuid, (p_prescription ->> 'id')::uuid,
      coalesce(v_item ->> 'medicine_name', ''),
      coalesce(v_item ->> 'strength', ''),
      coalesce(v_item ->> 'form', 'Tablet'),
      coalesce(v_item ->> 'dose', '1'),
      coalesce(nullif(v_item ->> 'frequency_per_day', '')::integer, 1),
      array(select jsonb_array_elements_text(coalesce(v_item -> 'times', '[]'::jsonb))),
      coalesce(v_item ->> 'food_timing', 'after_food'),
      coalesce(v_item ->> 'food_instructions', ''),
      nullif(v_item ->> 'duration_days', '')::integer,
      coalesce(v_item ->> 'instructions', ''),
      coalesce(nullif(v_item ->> 'start_date', '')::date, current_date)
    );
  end loop;
end;
$$;

create or replace function public.mark_prescription_dose(
  p_prescription_id uuid, p_item_id uuid, p_dose_key text, p_state text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_state not in ('taken', 'not_taken', 'skipped') then raise exception 'Invalid dose status.'; end if;
  if p_dose_key is null or length(p_dose_key) = 0 or length(p_dose_key) > 40 then
    raise exception 'Invalid dose entry.';
  end if;
  if not exists (
    select 1 from public.doctor_prescriptions p
    join public.prescription_items i on i.prescription_id = p.id
    where p.id = p_prescription_id and i.id = p_item_id and p.patient_id = auth.uid()
  ) then raise exception 'Prescription dose was not found.'; end if;

  update public.prescription_items i
  set taken_log = jsonb_set(coalesce(i.taken_log, '{}'::jsonb), array[p_dose_key], to_jsonb(p_state), true)
  where i.id = p_item_id and i.prescription_id = p_prescription_id;
end;
$$;

create or replace function public.delete_my_doctor_data()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_doctor_id uuid;
begin
  select d.id into v_doctor_id
  from public.doctors d
  where d.user_id = auth.uid();

  delete from public.patient_access_codes c
  where c.patient_id = auth.uid() or c.used_by_doctor_id = v_doctor_id;
  delete from public.doctor_patient_links l
  where l.patient_id = auth.uid() or l.doctor_id = v_doctor_id;
  delete from public.doctor_prescriptions p
  where p.patient_id = auth.uid() or p.doctor_id = v_doctor_id;
end;
$$;

revoke all on function public.generate_patient_access_code() from public;
revoke all on function public.link_patient_by_code(text) from public;
revoke all on function public.list_doctor_links() from public;
revoke all on function public.create_doctor_prescription(jsonb, jsonb) from public;
revoke all on function public.mark_prescription_dose(uuid, uuid, text, text) from public;
revoke all on function public.delete_my_doctor_data() from public;
grant execute on function public.generate_patient_access_code() to authenticated;
grant execute on function public.link_patient_by_code(text) to authenticated;
grant execute on function public.list_doctor_links() to authenticated;
grant execute on function public.create_doctor_prescription(jsonb, jsonb) to authenticated;
grant execute on function public.mark_prescription_dose(uuid, uuid, text, text) to authenticated;
grant execute on function public.delete_my_doctor_data() to authenticated;
