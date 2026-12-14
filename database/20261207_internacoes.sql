-- Execute após 20261207_alertas_plantao.sql. Mantém UUIDs e relações existentes.
begin;

create sequence if not exists public.pp_codigo_internacao_seq;
revoke all on sequence public.pp_codigo_internacao_seq from public, anon, authenticated;
alter table public.pacientes add column if not exists codigo_internacao text;
update public.pacientes
set codigo_internacao = 'INT-' || nextval('public.pp_codigo_internacao_seq'::regclass)::text
where codigo_internacao is null;
alter table public.pacientes alter column codigo_internacao set not null;
do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.pacientes'::regclass and conname='pacientes_codigo_internacao_key') then
    alter table public.pacientes add constraint pacientes_codigo_internacao_key unique(codigo_internacao);
  end if;
end $$;
alter sequence public.pp_codigo_internacao_seq owned by public.pacientes.codigo_internacao;

-- Atribui código inclusive quando o cliente tenta enviar um código próprio.
-- O SECURITY DEFINER é limitado à sequência; as policies da operação continuam ativas.
create or replace function public.pp_identificar_internacao()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.codigo_internacao := 'INT-' || nextval('public.pp_codigo_internacao_seq'::regclass)::text;
  else
    if new.codigo_internacao is distinct from old.codigo_internacao then
      raise exception 'O código de internação não pode ser alterado.';
    end if;
    if old.ativo is false and new.ativo is distinct from false then
      raise exception 'Para uma nova internação, crie um novo registro. O atendimento encerrado deve permanecer no histórico.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.pp_identificar_internacao() from public, anon, authenticated;
drop trigger if exists pacientes_identificar_internacao on public.pacientes;
create trigger pacientes_identificar_internacao before insert or update on public.pacientes
for each row execute function public.pp_identificar_internacao();

-- Impede criar um registro no banco antigo e só depois descobrir que não há código.
create or replace function public.pp_internacoes_disponiveis()
returns boolean language sql stable security invoker set search_path = public as $$
  select public.pp_perfil_ativo();
$$;
revoke all on function public.pp_internacoes_disponiveis() from public, anon;
grant execute on function public.pp_internacoes_disponiveis() to authenticated;

-- Mantém o contrato do alerta, acrescentando o identificador principal da internação.
create or replace function public.pp_alertas_fim_plantao()
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare
  agora timestamptz := statement_timestamp();
  agora_local timestamp := agora at time zone 'America/Sao_Paulo';
  fim_local timestamp;
  inicio timestamptz;
  fim timestamptz;
  pacientes_pendentes jsonb;
begin
  if auth.uid() is null or not public.pp_perfil_ativo() then
    raise exception 'É necessário um perfil ativo para consultar os alertas.' using errcode = '42501';
  end if;

  if agora_local::time < time '07:00' then
    fim_local := date_trunc('day', agora_local) + interval '7 hours';
  elsif agora_local::time < time '19:00' then
    fim_local := date_trunc('day', agora_local) + interval '19 hours';
  else
    fim_local := date_trunc('day', agora_local) + interval '1 day 7 hours';
  end if;
  fim := fim_local at time zone 'America/Sao_Paulo';
  inicio := (fim_local - interval '12 hours') at time zone 'America/Sao_Paulo';

  if agora < fim - interval '1 hour' or agora >= fim then
    return jsonb_build_object('ativo', false, 'janela_id', null,
      'inicio_turno', null, 'fim_turno', null, 'pendentes', '[]'::jsonb);
  end if;

  select coalesce(jsonb_agg(to_jsonb(pendente) order by pendente.setor, pendente.leito, pendente.id), '[]'::jsonb)
  into pacientes_pendentes
  from (
    select p.id, p.codigo_internacao, p.identificacao, coalesce(l.identificacao, p.leito) as leito, s.nome as setor,
      exists (select 1 from public.passagens_plantao r
        where r.paciente_id = p.id and r.ativo and r.rascunho is true) as tem_rascunho
    from public.pacientes p
    join public.setores s on s.id = p.setor_id
    left join public.leitos l on l.id = p.leito_id
    where p.ativo and public.pp_acesso_setor(p.setor_id::text)
      and not exists (
        select 1 from public.passagens_plantao pp
        where pp.paciente_id = p.id and pp.ativo and pp.rascunho is not true
          and coalesce(pp.finalizada_em, pp.data_hora) >= inicio
          and coalesce(pp.finalizada_em, pp.data_hora) < fim
      )
  ) pendente;

  return jsonb_build_object('ativo', true, 'janela_id', fim,
    'inicio_turno', inicio, 'fim_turno', fim, 'pendentes', pacientes_pendentes);
end;
$$;

commit;
