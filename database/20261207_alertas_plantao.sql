-- Execute após as migrações de administração e de relatórios de 07/12.
-- O servidor determina o turno e o instante real de finalização.
begin;

alter table public.passagens_plantao add column if not exists finalizada_em timestamptz;

create or replace function public.pp_marcar_finalizacao_passagem()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.finalizada_em := case when new.rascunho is not true then clock_timestamp() else null end;
  elsif old.rascunho is true and new.rascunho is not true then
    new.finalizada_em := clock_timestamp();
  else
    new.finalizada_em := old.finalizada_em;
  end if;
  return new;
end;
$$;

drop trigger if exists passagens_marcar_finalizacao on public.passagens_plantao;
create trigger passagens_marcar_finalizacao before insert or update on public.passagens_plantao
for each row execute function public.pp_marcar_finalizacao_passagem();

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
    select p.id, p.identificacao, coalesce(l.identificacao, p.leito) as leito, s.nome as setor,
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
revoke all on function public.pp_alertas_fim_plantao() from public, anon;
grant execute on function public.pp_alertas_fim_plantao() to authenticated;

commit;
