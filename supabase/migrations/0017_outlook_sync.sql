-- Single-owner Outlook mirror. Only the service role may access credentials/queue.
alter table public.events add column reminder_minutes integer not null default 30
  check (reminder_minutes between 0 and 10080);

create table public.outlook_connection (
  user_id uuid primary key references auth.users(id) on delete cascade,
  calendar_id text not null,
  refresh_ciphertext text not null
);
create table public.outlook_queue (
  event_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  version bigint not null default 1,
  synced_version bigint not null default 0,
  desired jsonb,
  graph_id text,
  lease uuid,
  lease_until timestamptz,
  last_error text
);
alter table public.outlook_connection enable row level security;
alter table public.outlook_queue enable row level security;
revoke all on public.outlook_connection, public.outlook_queue from public, anon, authenticated;
grant select, insert, update, delete on public.outlook_connection, public.outlook_queue to service_role;

create function public.outlook_enqueue() returns trigger
language plpgsql security definer set search_path = '' as $$
declare uid uuid; eid uuid; payload jsonb;
begin
  if TG_OP = 'DELETE' then
    uid := old.user_id; eid := old.id; payload := null;
  else
    uid := new.user_id; eid := new.id;
    payload := jsonb_build_object('title', new.title, 'starts_at', new.starts_at,
      'ends_at', new.ends_at, 'reminder_minutes', new.reminder_minutes);
  end if;
  if exists (select 1 from public.outlook_connection where user_id = uid)
     and (TG_OP <> 'DELETE' or exists (select 1 from public.outlook_queue where event_id = eid)) then
    insert into public.outlook_queue(event_id,user_id,desired) values(eid,uid,payload)
    on conflict(event_id) do update set desired=excluded.desired,
      version=public.outlook_queue.version+1, last_error=null;
  end if;
  return null;
end;
$$;
revoke all on function public.outlook_enqueue() from public, anon, authenticated;
create trigger outlook_event_changes after insert or update of title,starts_at,ends_at,reminder_minutes or delete
on public.events for each row execute function public.outlook_enqueue();

create function public.outlook_claim(p_user uuid,p_event uuid,p_lease uuid)
returns setof public.outlook_queue language sql set search_path = '' as $$
  update public.outlook_queue set lease=p_lease,lease_until=now()+interval '2 minutes'
  where event_id=p_event and user_id=p_user and synced_version<version
    and (lease_until is null or lease_until<now())
  returning *;
$$;
revoke all on function public.outlook_claim(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.outlook_claim(uuid,uuid,uuid) to service_role;
