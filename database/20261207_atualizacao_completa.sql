-- Atualização do PassaPlantão: relatórios, alertas, internações e formulários.
-- Aplicar no banco existente após 20261109_administracao_historico.sql.
-- Reúne as quatro migrações de 07/12 em uma transação.
begin;

-- Origem: 20261207_relatorio_historico.sql
-- Execute após 20261109_administracao_historico.sql.
-- Permite leitura completa do histórico arquivado somente nos setores autorizados.
-- As regras de inserção/alteração e os helpers usados na escrita não são alterados.

create or replace function public.pp_leitura_passagem_historico(p_passagem_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.pp_perfil_ativo() and exists (
    select 1
    from public.passagens_plantao pp
    join public.pacientes pa on pa.id = pp.paciente_id
    where pp.id = p_passagem_id
      and public.pp_acesso_setor(pa.setor_id::text)
  );
$$;
revoke all on function public.pp_leitura_passagem_historico(uuid) from public, anon;
grant execute on function public.pp_leitura_passagem_historico(uuid) to authenticated;

drop policy if exists pendencias_leitura on public.pendencias;
create policy pendencias_leitura on public.pendencias for select to authenticated
using (public.pp_leitura_passagem_historico(passagem_id));

drop policy if exists checklist_leitura on public.itens_checklist;
create policy checklist_leitura on public.itens_checklist for select to authenticated
using (public.pp_leitura_passagem_historico(passagem_id));

drop policy if exists confirmacoes_leitura on public.confirmacoes_checklist;
create policy confirmacoes_leitura on public.confirmacoes_checklist for select to authenticated
using (exists (
  select 1 from public.itens_checklist i
  where i.id = confirmacoes_checklist.item_id and public.pp_leitura_passagem_historico(i.passagem_id)
));

-- O app exige este contrato antes de exportar, pois RLS oculta linhas sem erro.
-- Criado na mesma transação das policies: banco sem migração não gera PDF parcial.
create or replace function public.pp_relatorio_historico_disponivel()
returns boolean language sql stable security invoker set search_path = public as $$
  select public.pp_perfil_ativo();
$$;
revoke all on function public.pp_relatorio_historico_disponivel() from public, anon;
grant execute on function public.pp_relatorio_historico_disponivel() to authenticated;


-- Origem: 20261207_alertas_plantao.sql
-- Execute após as migrações de administração e de relatórios de 07/12.
-- O servidor determina o turno e o instante real de finalização.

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


-- Origem: 20261207_internacoes.sql
-- Execute após 20261207_alertas_plantao.sql. Mantém UUIDs e relações existentes.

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


-- Origem: 20261207_formularios_por_funcao.sql
-- Execute após 20261207_internacoes.sql. Não altera passagens finalizadas antigas.

alter table public.passagens_plantao add column if not exists perfil_formulario text;
alter table public.passagens_plantao alter column estado_geral drop not null;
do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.passagens_plantao'::regclass and conname='passagens_perfil_formulario_check') then
    alter table public.passagens_plantao add constraint passagens_perfil_formulario_check
      check(perfil_formulario in ('enfermeiro', 'tecnico'));
  end if;
end $$;

create or replace function public.pp_perfil_formulario_por_funcao(p_funcao text)
returns text language plpgsql immutable set search_path = public as $$
declare
  nome text := regexp_replace(lower(translate(trim(p_funcao),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
    'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc')), '\s+', ' ', 'g');
begin
  if nome ~ '^enfermeir[oa]($|[^a-z])' then return 'enfermeiro'; end if;
  if nome in ('tecnico', 'tecnica', 'tecnico de enfermagem', 'tecnica de enfermagem', 'tecnico em enfermagem', 'tecnica em enfermagem', 'tecnico enfermagem', 'tecnica enfermagem') then return 'tecnico'; end if;
  return null;
end;
$$;

create or replace function public.pp_perfil_formulario_atual()
returns text language sql stable security invoker set search_path = public as $$
  select public.pp_perfil_formulario_por_funcao(funcao)
  from public.profissionais where auth_id = auth.uid() and ativo;
$$;
revoke all on function public.pp_perfil_formulario_atual() from public, anon;
grant execute on function public.pp_perfil_formulario_atual() to authenticated;

create or replace function public.pp_restringir_classificacao_dependencia()
returns trigger language plpgsql set search_path = public as $$
begin
  -- Não bloqueia os demais dados do cadastro nem exige classificação na admissão.
  if (tg_op = 'INSERT' and new.nivel_dependencia is not null)
     or (tg_op = 'UPDATE' and new.nivel_dependencia is distinct from old.nivel_dependencia) then
    if public.pp_perfil_formulario_atual() is distinct from 'enfermeiro' then
      raise exception 'Somente enfermeiros podem registrar o nível de dependência.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists pacientes_classificacao_dependencia on public.pacientes;
create trigger pacientes_classificacao_dependencia before insert or update of nivel_dependencia on public.pacientes
for each row execute function public.pp_restringir_classificacao_dependencia();

create or replace function public.pp_definir_formulario_passagem()
returns trigger language plpgsql set search_path = public as $$
declare
  perfil text;
  dependencia text;
  atualizar_dependencia boolean;
begin
  -- Alterar a visibilidade de uma passagem finalizada não muda seu formulário.
  -- O gatilho existente de proteção continua rejeitando alterações do conteúdo.
  if tg_op = 'UPDATE' and old.rascunho is not true then return new; end if;
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'ativo') = (to_jsonb(old) - 'ativo') then return new; end if;

  perfil := public.pp_perfil_formulario_atual();
  if perfil is null then
    raise exception 'Sua função não está habilitada para preencher uma passagem.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.perfil_formulario is not null and old.perfil_formulario <> perfil then
    raise exception 'Este rascunho pertence a outro tipo de formulário. Registre uma nova passagem.' using errcode = '42501';
  end if;
  if new.perfil_formulario is not null and new.perfil_formulario <> perfil then
    raise exception 'Sua função mudou. Reabra o formulário antes de salvar.' using errcode = '42501';
  end if;
  new.perfil_formulario := perfil;

  perform 1 from public.pacientes where id = new.paciente_id and ativo;
  if not found then
    raise exception 'A internação não está disponível para novos registros.' using errcode = '42501';
  end if;
  if jsonb_typeof(new.ficha) is distinct from 'object' then
    raise exception 'As respostas do formulário devem estar em formato válido.';
  end if;

  if perfil = 'tecnico' then
    if new.estado_geral is not null or new.ficha ? 'nivel_dependencia' or new.ficha ? 'estado_geral' or new.ficha ? '_atualizar_dependencia' then
      raise exception 'O formulário técnico não permite estado geral nem nível de dependência.' using errcode = '42501';
    end if;
  else
    if new.estado_geral is null then
      raise exception 'Informe o estado geral no formulário do enfermeiro.' using errcode = '23502';
    end if;
    if new.ficha ? '_atualizar_dependencia' and jsonb_typeof(new.ficha -> '_atualizar_dependencia') is distinct from 'boolean' then
      raise exception 'A confirmação da classificação deve estar em formato válido.';
    end if;
    atualizar_dependencia := coalesce((new.ficha ->> '_atualizar_dependencia')::boolean, false);
    new.ficha := new.ficha - '_atualizar_dependencia';
    dependencia := nullif(new.ficha ->> 'nivel_dependencia', '');
    if dependencia is not null then
      if dependencia not in ('Cuidados Mínimos', 'Cuidados Intermediários', 'Alta Dependência', 'Cuidados Semi-intensivos', 'Cuidados Intensivos') then
        raise exception 'Nível de dependência inválido.';
      end if;
      if atualizar_dependencia then
        -- Só uma classificação intencional altera o paciente; snapshots antigos não o fazem.
        update public.pacientes set nivel_dependencia = dependencia where id = new.paciente_id;
        if not found then raise exception 'Não foi possível salvar a classificação da internação.'; end if;
      end if;
    elsif atualizar_dependencia then
      raise exception 'Selecione o nível de dependência para atualizar a classificação.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists passagens_definir_formulario on public.passagens_plantao;
create trigger passagens_definir_formulario before insert or update on public.passagens_plantao
for each row execute function public.pp_definir_formulario_passagem();

-- Uma passagem técnica mais recente não apaga a última avaliação clínica finalizada.
create or replace function public.pp_ultimas_avaliacoes(p_paciente_ids uuid[])
returns jsonb language plpgsql stable security invoker set search_path = public as $$
declare resultado jsonb;
begin
  if auth.uid() is null or not public.pp_perfil_ativo() then
    raise exception 'É necessário um perfil ativo para consultar as avaliações.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(avaliacao)), '[]'::jsonb) into resultado
  from (
    select distinct on (pp.paciente_id)
      pp.paciente_id, pp.id as passagem_id, pp.estado_geral, pp.data_hora, pp.finalizada_em
    from public.passagens_plantao pp
    where pp.paciente_id = any(coalesce(p_paciente_ids, array[]::uuid[]))
      and pp.ativo and pp.rascunho is not true and pp.estado_geral is not null
    order by pp.paciente_id, coalesce(pp.finalizada_em, pp.data_hora) desc nulls last, pp.id desc
  ) avaliacao;
  return resultado;
end;
$$;
revoke all on function public.pp_ultimas_avaliacoes(uuid[]) from public, anon;
grant execute on function public.pp_ultimas_avaliacoes(uuid[]) to authenticated;


commit;
