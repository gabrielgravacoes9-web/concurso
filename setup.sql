-- Execute uma vez no SQL Editor de um projeto Supabase dedicado ao concurso.
begin;
create table public.texture_contest (
  singleton boolean primary key default true check (singleton),
  ends_at timestamptz not null
);
insert into public.texture_contest values (true, now() + interval '7 days');

create table public.texture_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique,
  name text not null check (char_length(name) between 1 and 60),
  image text not null check (
    char_length(image) <= 1400000 and
    image ~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$'
  ),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.texture_votes (
  voter_id uuid primary key,
  entry_id uuid not null references public.texture_entries(id) on delete cascade
);
alter table public.texture_contest enable row level security;
alter table public.texture_entries enable row level security;
alter table public.texture_votes enable row level security;
revoke all on public.texture_contest, public.texture_entries, public.texture_votes from anon, authenticated;

create function public.texture_approval_deadline() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.approved is distinct from old.approved and
     now() >= (select ends_at from public.texture_contest where singleton) then
    raise exception 'A aprovação encerrou com o concurso';
  end if;
  return new;
end;
$$;
create trigger texture_approval_deadline
before update of approved on public.texture_entries
for each row execute function public.texture_approval_deadline();
revoke all on function public.texture_approval_deadline() from public;

create function public.texture_snapshot() returns jsonb
language sql security definer set search_path = '' as $$
  select jsonb_build_object(
    'ends', (select ends_at from public.texture_contest where singleton),
    'now', now(),
    'vote', (select entry_id from public.texture_votes where voter_id = auth.uid()),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'name', e.name, 'image', e.image,
        'order', extract(epoch from e.created_at) * 1000,
        'votes', (select count(*) from public.texture_votes v where v.entry_id = e.id)
      ) order by e.created_at, e.id)
      from public.texture_entries e where e.approved
    ), '[]'::jsonb)
  );
$$;
create function public.texture_submit(p_name text, p_image text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  if auth.uid() is null then raise exception 'Sessão necessária'; end if;
  if now() >= (select ends_at from public.texture_contest where singleton) then
    raise exception 'Concurso encerrado';
  end if;
  insert into public.texture_entries(owner_id, name, image)
    values (auth.uid(), trim(p_name), p_image) returning id into new_id;
  return new_id;
exception when unique_violation then
  raise exception 'Você já enviou uma criação';
end;
$$;
create function public.texture_vote(p_entry uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sessão necessária'; end if;
  if now() >= (select ends_at from public.texture_contest where singleton) then
    raise exception 'Votação encerrada';
  end if;
  if not exists (select 1 from public.texture_entries where id = p_entry and approved) then
    raise exception 'Criação indisponível';
  end if;
  insert into public.texture_votes(voter_id, entry_id) values (auth.uid(), p_entry);
exception when unique_violation then
  raise exception 'Seu voto já foi registrado';
end;
$$;
revoke all on function public.texture_snapshot() from public;
revoke all on function public.texture_submit(text,text) from public;
revoke all on function public.texture_vote(uuid) from public;
grant execute on function public.texture_snapshot() to anon, authenticated;
grant execute on function public.texture_submit(text,text), public.texture_vote(uuid) to authenticated;
commit;
