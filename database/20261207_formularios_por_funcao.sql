-- Execute após 20261207_internacoes.sql. Não altera passagens finalizadas antigas.
begin;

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
