-- Schema inicial sintético: as regras são instaladas pelas migrações reais.
-- Substitui somente Supabase Auth e as tabelas pré-existentes ao primeiro SQL versionado.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create table public.setores (
  id uuid primary key default gen_random_uuid(), nome text not null
);
create table public.profissionais (
  id uuid primary key default gen_random_uuid(), auth_id uuid unique,
  nome text not null, email text not null unique, funcao text not null default 'Enfermeiro',
  nivel_acesso text not null default 'assistencial', criado_em timestamptz not null default now()
);
create table public.profissional_setor (
  profissional_id uuid not null references public.profissionais(id),
  setor_id uuid not null references public.setores(id), primary key(profissional_id, setor_id)
);
create table public.pacientes (
  id uuid primary key default gen_random_uuid(), identificacao text not null,
  setor_id uuid not null references public.setores(id), leito text,
  nivel_dependencia text
);
create table public.passagens_plantao (
  id uuid primary key default gen_random_uuid(),
  paciente_id uuid not null references public.pacientes(id),
  profissional_id uuid not null references public.profissionais(id),
  estado_geral text, observacao text, data_hora timestamptz not null default now()
);
create table public.pendencias (
  id uuid primary key default gen_random_uuid(),
  passagem_id uuid not null references public.passagens_plantao(id),
  descricao text not null, status text not null default 'pendente'
);
grant select, insert, update on public.setores, public.profissionais,
  public.profissional_setor, public.pacientes, public.passagens_plantao,
  public.pendencias to authenticated;
