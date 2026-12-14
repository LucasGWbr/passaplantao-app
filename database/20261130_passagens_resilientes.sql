-- Aplicar depois de 20261109_administracao_historico.sql, antes do app atualizado.
-- Não modifica o conteúdo de passagens já existentes.
begin;

-- Os recibos técnicos usam a tabela existente, sem duplicar dados clínicos.
-- SHA256 nativo do PostgreSQL dispensa extensões e guarda somente a impressão
-- digital do pedido, sem snapshots de passagens dentro de outras passagens.
alter table public.passagens_plantao
  add column if not exists operacoes_salvamento jsonb not null default '{}'::jsonb;

-- Compatibilidade com quem aplicou a primeira versão desta migração.
-- ALTER TABLE mantém trava exclusiva até COMMIT: nenhum app pode observar o
-- intervalo em que a proteção é retirada para importar só os recibos técnicos.
-- A tabela antiga, caso exista, é preservada e deixa de ser usada pelas RPCs.
do $$
declare
  recibo record;
  passagem public.passagens_plantao%rowtype;
  chave text;
  metadados jsonb;
begin
  if to_regclass('public.pp_operacoes_passagem') is null then return; end if;
  drop trigger if exists passagens_proteger_finalizada on public.passagens_plantao;
  for recibo in execute 'select * from public.pp_operacoes_passagem' loop
    chave := recibo.auth_id::text || ':' || recibo.operacao_id;
    metadados := jsonb_build_object('profissional_id', recibo.profissional_id,
      'requisicao_hash', encode(sha256(convert_to(recibo.requisicao::text, 'UTF8')), 'hex'));
    select * into passagem from public.passagens_plantao where id::text = recibo.resultado->>'id';
    if not found then raise exception 'Não foi encontrada a passagem do recibo antigo %.', chave; end if;
    if passagem.operacoes_salvamento ? chave and passagem.operacoes_salvamento->chave is distinct from metadados then
      raise exception 'Recibo antigo incompatível com a operação %.', chave;
    end if;
    if exists (select 1 from public.passagens_plantao p
      where p.id <> passagem.id and p.operacoes_salvamento ? chave) then
      raise exception 'Operação % encontrada em mais de uma passagem.', chave;
    end if;
    update public.passagens_plantao
    set operacoes_salvamento = operacoes_salvamento || jsonb_build_object(chave, metadados)
    where id = passagem.id;
  end loop;
  create trigger passagens_proteger_finalizada before update or delete on public.passagens_plantao
  for each row execute function public.pp_proteger_passagem_finalizada();
end;
$$;

create index if not exists passagens_operacoes_salvamento_idx
  on public.passagens_plantao using gin (operacoes_salvamento);

-- SECURITY INVOKER preserva a identidade SQL do chamador: somente o dono da
-- RPC SECURITY DEFINER pode anexar recibos. Não confia em GUCs que um cliente
-- poderia definir com set_config. O administrador do app continua authenticated.
create or replace function public.pp_proteger_operacoes_salvamento()
returns trigger language plpgsql security invoker set search_path = public as $$
declare
  dono_rpc text;
begin
  if new.operacoes_salvamento is null or jsonb_typeof(new.operacoes_salvamento) <> 'object' then
    raise exception 'Metadados da operação inválidos.';
  end if;
  if tg_op = 'INSERT' then
    if new.operacoes_salvamento = '{}'::jsonb then return new; end if;
  elsif new.operacoes_salvamento = old.operacoes_salvamento then
    return new;
  end if;
  select pg_get_userbyid(proowner) into dono_rpc from pg_proc
  where oid = 'public.pp_salvar_passagem(text,text,jsonb)'::regprocedure;
  if current_user::text is distinct from dono_rpc then
    raise exception 'Os recibos de salvamento só podem ser registrados pelo servidor.';
  end if;
  if tg_op = 'UPDATE' and exists (
    select 1 from jsonb_each(old.operacoes_salvamento) anterior
    where new.operacoes_salvamento->anterior.key is distinct from anterior.value
  ) then
    raise exception 'Não é permitido alterar ou remover recibos de salvamento.';
  end if;
  return new;
end;
$$;
drop trigger if exists passagens_operacoes_proteger on public.passagens_plantao;
create trigger passagens_operacoes_proteger before insert or update of operacoes_salvamento
on public.passagens_plantao for each row execute function public.pp_proteger_operacoes_salvamento();

create index if not exists passagens_criticos_paciente_idx
  on public.passagens_plantao (paciente_id) where ativo and not rascunho;
create index if not exists checklist_criticos_pendentes_idx
  on public.itens_checklist (passagem_id, id)
  where prioridade = 'critico' and cancelado_em is null;

-- A trava no paciente serializa novas passagens/finalizações concorrentes.
-- A consulta acontece DEPOIS da trava e abrange todos os finalizados ativos.
create or replace function public.pp_bloquear_passagem_com_critico_pendente()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  paciente public.pacientes%rowtype;
  verificar boolean;
begin
  select * into paciente from public.pacientes where id = new.paciente_id for update;
  if not found then raise exception 'Paciente não encontrado.'; end if;

  if tg_op = 'INSERT' then
    verificar := new.ativo;
  else
    verificar := new.ativo and (
      (old.rascunho and not new.rascunho) or not old.ativo
      or new.paciente_id is distinct from old.paciente_id
    );
  end if;
  if not verificar then return new; end if;
  if paciente.ativo is distinct from true then
    raise exception 'Não é possível registrar passagem para um paciente que recebeu alta.';
  end if;
  if exists (
    select 1 from public.passagens_plantao p
    join public.itens_checklist i on i.passagem_id = p.id
    where p.paciente_id = new.paciente_id and p.ativo and not p.rascunho
      and p.id is distinct from new.id
      and i.prioridade = 'critico' and i.cancelado_em is null
      and not exists (select 1 from public.confirmacoes_checklist c where c.item_id = i.id)
  ) then
    raise exception using errcode = 'P0001',
      message = 'Confirme todos os cuidados críticos pendentes antes de registrar a próxima passagem.';
  end if;
  return new;
end;
$$;

-- Recria também em instalações onde uma migração antiga removeu o trigger.
drop trigger if exists passagens_bloquear_criticos_pendentes on public.passagens_plantao;
create trigger passagens_bloquear_criticos_pendentes
before insert or update of rascunho, ativo, paciente_id on public.passagens_plantao
for each row execute function public.pp_bloquear_passagem_com_critico_pendente();

-- O mesmo controle vale para INSERT direto em confirmacoes_checklist.
create or replace function public.pp_validar_recebimento_passagem()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  item public.itens_checklist%rowtype;
  passagem public.passagens_plantao%rowtype;
  paciente public.pacientes%rowtype;
  profissional_atual text := public.pp_profissional_atual()::text;
begin
  if profissional_atual is null then raise exception 'Perfil profissional indisponível ou desativado.'; end if;
  select * into item from public.itens_checklist where id = new.item_id;
  if not found then raise exception 'Cuidado não encontrado.'; end if;
  select * into passagem from public.passagens_plantao where id = item.passagem_id;
  select * into paciente from public.pacientes where id = passagem.paciente_id for update;
  -- O item pode ter sido cancelado enquanto a confirmação aguardava a trava.
  select * into item from public.itens_checklist where id = new.item_id;
  if not found then raise exception 'Cuidado não encontrado.'; end if;
  if not public.pp_acesso_setor(paciente.setor_id::text) then raise exception 'Sem acesso ao setor deste cuidado.'; end if;
  if item.registrado_por::text = profissional_atual then raise exception 'O autor não pode confirmar o próprio cuidado.'; end if;
  select * into passagem from public.passagens_plantao where id = item.passagem_id;
  if not passagem.ativo or passagem.rascunho or item.cancelado_em is not null then
    raise exception 'Somente cuidados ativos de passagens finalizadas podem ser recebidos.';
  end if;
  if new.confirmado_por::text is distinct from profissional_atual then
    raise exception 'Não é permitido confirmar em nome de outro profissional.';
  end if;
  return new;
end;
$$;

drop trigger if exists confirmacoes_validar_passagem on public.confirmacoes_checklist;
create trigger confirmacoes_validar_passagem before insert on public.confirmacoes_checklist
for each row execute function public.pp_validar_recebimento_passagem();

create or replace function public.pp_salvar_passagem(
  p_operacao_id text,
  p_passagem_id text default null,
  p_dados jsonb default '{}'::jsonb
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  perfil public.profissionais%rowtype;
  paciente public.pacientes%rowtype;
  passagem public.passagens_plantao%rowtype;
  entrada public.passagens_plantao%rowtype;
  atual public.itens_checklist%rowtype;
  requisicao jsonb;
  chave_operacao text;
  requisicao_hash text;
  item jsonb;
  alvo_paciente text;
  criar boolean := p_passagem_id is null;
  finalizar boolean;
begin
  if auth.uid() is null then raise exception 'Entre novamente para salvar a passagem.'; end if;
  select * into perfil from public.profissionais where auth_id = auth.uid() and ativo;
  if not found then raise exception 'Perfil profissional indisponível ou desativado.'; end if;
  if nullif(trim(p_operacao_id), '') is null or length(p_operacao_id) > 128 then
    raise exception 'Identificador da operação inválido.';
  end if;
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then
    raise exception 'Dados da passagem inválidos.';
  end if;
  requisicao := jsonb_build_object('passagem_id', p_passagem_id, 'dados', p_dados);
  chave_operacao := auth.uid()::text || ':' || p_operacao_id;
  requisicao_hash := encode(sha256(convert_to(requisicao::text, 'UTF8')), 'hex');
  -- O mesmo identificador só executa uma vez, inclusive em chamadas simultâneas.
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':' || p_operacao_id, 0));
  select * into passagem from public.passagens_plantao
  where operacoes_salvamento ? chave_operacao;
  if found then
    if passagem.operacoes_salvamento->chave_operacao->>'requisicao_hash' is distinct from requisicao_hash
      or passagem.operacoes_salvamento->chave_operacao->>'profissional_id' is distinct from perfil.id::text then
      raise exception 'Esta operação já foi utilizada com outros dados.';
    end if;
    if not exists (select 1 from public.pacientes p where p.id = passagem.paciente_id
      and public.pp_acesso_setor(p.setor_id::text)) then
      raise exception 'Sem acesso ao setor desta passagem.';
    end if;
    return to_jsonb(passagem) - 'operacoes_salvamento';
  end if;

  -- A trava da operação continua retida fora desta subtransação. Só PP001
  -- prova que não havia recibo anterior e que todas as mutações foram desfeitas;
  -- erros de autenticação/replay acima não permitem descartar uma tentativa.
  begin
  if criar then
    alvo_paciente := p_dados->>'paciente_id';
  else
    select * into passagem from public.passagens_plantao where id::text = p_passagem_id;
    if not found then raise exception 'Passagem não encontrada.'; end if;
    alvo_paciente := passagem.paciente_id::text;
  end if;
  select * into paciente from public.pacientes where id::text = alvo_paciente for update;
  if not found then raise exception 'Paciente não encontrado.'; end if;
  if not public.pp_acesso_setor(paciente.setor_id::text) then
    raise exception 'Sem acesso ao setor desta passagem.';
  end if;
  if paciente.ativo is distinct from true then
    raise exception 'Não é possível registrar passagem para um paciente que recebeu alta.';
  end if;
  if not criar then
    select * into passagem from public.passagens_plantao where id::text = p_passagem_id for update;
    if not passagem.ativo or not passagem.rascunho then
      raise exception 'Passagem finalizada ou arquivada: somente consulta.';
    end if;
    if passagem.profissional_id is distinct from perfil.id then
      raise exception 'Somente o autor pode editar o rascunho.';
    end if;
    if p_dados ? 'paciente_id' and p_dados->>'paciente_id' is distinct from paciente.id::text then
      raise exception 'Não é permitido alterar o paciente da passagem.';
    end if;
  end if;

  entrada := jsonb_populate_record(null::public.passagens_plantao, p_dados);
  if nullif(trim(p_dados->>'estado_geral'), '') is null then
    raise exception 'Informe o estado geral.';
  end if;
  if coalesce(p_dados->>'tipo_ficha', 'clinica') not in ('clinica', 'obstetrica') then
    raise exception 'Tipo de ficha inválido.';
  end if;
  if p_dados ? 'itensChecklist' and jsonb_typeof(p_dados->'itensChecklist') <> 'array' then
    raise exception 'Lista de cuidados inválida.';
  end if;
  if p_dados ? 'pendencias' and jsonb_typeof(p_dados->'pendencias') <> 'array' then
    raise exception 'Lista de pendências inválida.';
  end if;
  if p_dados ? 'ficha' and jsonb_typeof(p_dados->'ficha') <> 'object' then
    raise exception 'Ficha inválida.';
  end if;
  finalizar := coalesce((p_dados->>'rascunho')::boolean, true) = false;

  if criar then
    insert into public.passagens_plantao
      (paciente_id, profissional_id, estado_geral, observacao, ficha, tipo_ficha, rascunho, ativo, data_hora)
    values (paciente.id, perfil.id, entrada.estado_geral, coalesce(entrada.observacao, ''),
      coalesce(entrada.ficha, '{}'::jsonb), coalesce(entrada.tipo_ficha, 'clinica'), true, true, now())
    returning * into passagem;
    for item in select value from jsonb_array_elements(coalesce(p_dados->'pendencias', '[]'::jsonb)) loop
      if nullif(trim(item->>'descricao'), '') is null then raise exception 'Informe a descrição da pendência.'; end if;
      insert into public.pendencias(passagem_id, descricao, status)
      values (passagem.id, trim(item->>'descricao'), 'pendente');
    end loop;
  else
    update public.passagens_plantao set estado_geral = entrada.estado_geral,
      observacao = coalesce(entrada.observacao, ''), ficha = coalesce(entrada.ficha, '{}'::jsonb),
      tipo_ficha = coalesce(entrada.tipo_ficha, 'clinica')
    where id = passagem.id returning * into passagem;
  end if;

  if p_dados ? 'itensChecklist' then
    if exists (select 1 from jsonb_array_elements(p_dados->'itensChecklist') x
      where nullif(x->>'id', '') is not null group by x->>'id' having count(*) > 1) then
      raise exception 'A lista contém um cuidado repetido.';
    end if;
    -- Itens removidos do formulário ficam cancelados; o histórico não é apagado.
    for atual in select * from public.itens_checklist i where i.passagem_id = passagem.id
      and i.cancelado_em is null and not exists(select 1 from public.confirmacoes_checklist c where c.item_id = i.id)
    loop
      if not exists (select 1 from jsonb_array_elements(p_dados->'itensChecklist') x
        where x->>'id' = atual.id::text and not coalesce((x->>'cancelarAgora')::boolean, false)) then
        if atual.registrado_por is distinct from perfil.id then
          raise exception 'Somente o autor pode cancelar o cuidado.';
        end if;
        update public.itens_checklist set cancelado_em = now(), cancelado_por = perfil.id::text where id = atual.id;
      end if;
    end loop;
    for item in select value from jsonb_array_elements(p_dados->'itensChecklist') loop
      if nullif(item->>'id', '') is not null then
        select * into atual from public.itens_checklist
        where id::text = item->>'id' and passagem_id = passagem.id;
        if not found then raise exception 'Cuidado não encontrado nesta passagem.'; end if;
        if coalesce((item->>'cancelarAgora')::boolean, false) then
          if atual.cancelado_em is null then raise exception 'Cuidados confirmados não podem ser cancelados.'; end if;
          continue;
        end if;
        if atual.cancelado_em is null and not exists(select 1 from public.confirmacoes_checklist c where c.item_id = atual.id) then
          if atual.registrado_por is distinct from perfil.id then
            raise exception 'Somente o autor pode editar o cuidado.';
          end if;
          if nullif(trim(item->>'descricao'), '') is null then raise exception 'Informe a descrição do cuidado.'; end if;
          update public.itens_checklist set descricao = trim(item->>'descricao') where id = atual.id;
        elsif trim(item->>'descricao') is distinct from atual.descricao then
          raise exception 'Cuidados confirmados ou cancelados não podem ser alterados.';
        end if;
      elsif nullif(trim(item->>'descricao'), '') is not null then
        insert into public.itens_checklist(passagem_id, descricao, prioridade, registrado_por)
        values (passagem.id, trim(item->>'descricao'), coalesce(item->>'prioridade', 'rotina'), perfil.id);
      end if;
    end loop;
  end if;

  if p_dados ? 'nivel_dependencia' then
    update public.pacientes set nivel_dependencia = p_dados->>'nivel_dependencia' where id = paciente.id;
  end if;
  -- O recibo é anexado no mesmo UPDATE que sela o rascunho; não exige abrir
  -- exceção à imutabilidade de uma passagem já finalizada.
  update public.passagens_plantao set rascunho = not finalizar,
    operacoes_salvamento = operacoes_salvamento || jsonb_build_object(chave_operacao,
      jsonb_build_object('profissional_id', perfil.id::text, 'requisicao_hash', requisicao_hash))
  where id = passagem.id returning * into passagem;
  return to_jsonb(passagem) - 'operacoes_salvamento';
  exception when others then
    raise exception using errcode = 'PP001', message = sqlerrm;
  end;
end;
$$;

-- Repetir uma confirmação nunca altera seu horário nem cria uma segunda linha.
create or replace function public.pp_confirmar_item(p_item_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  perfil public.profissionais%rowtype;
  item public.itens_checklist%rowtype;
  passagem public.passagens_plantao%rowtype;
  paciente public.pacientes%rowtype;
  confirmacao public.confirmacoes_checklist%rowtype;
begin
  if auth.uid() is null then raise exception 'Entre novamente para confirmar o cuidado.'; end if;
  select * into perfil from public.profissionais where auth_id = auth.uid() and ativo;
  if not found then raise exception 'Perfil profissional indisponível ou desativado.'; end if;
  select * into item from public.itens_checklist where id::text = p_item_id;
  if not found then raise exception 'Cuidado não encontrado.'; end if;
  select * into passagem from public.passagens_plantao where id = item.passagem_id;
  select * into paciente from public.pacientes where id = passagem.paciente_id for update;
  select * into item from public.itens_checklist where id::text = p_item_id;
  if not found then raise exception 'Cuidado não encontrado.'; end if;
  if not public.pp_acesso_setor(paciente.setor_id::text) then raise exception 'Sem acesso ao setor deste cuidado.'; end if;
  if item.registrado_por = perfil.id then raise exception 'O autor não pode confirmar o próprio cuidado.'; end if;
  -- Releitura sob a trava compartilhada com finalização/arquivamento.
  select * into passagem from public.passagens_plantao where id = item.passagem_id;
  if not passagem.ativo or passagem.rascunho or item.cancelado_em is not null then
    raise exception 'Somente cuidados ativos de passagens finalizadas podem ser recebidos.';
  end if;
  select * into confirmacao from public.confirmacoes_checklist
  where item_id = item.id and confirmado_por = perfil.id;
  if found then return to_jsonb(confirmacao); end if;
  insert into public.confirmacoes_checklist(item_id, confirmado_por)
  values (item.id, perfil.id) on conflict (item_id, confirmado_por) do nothing
  returning * into confirmacao;
  if not found then
    select * into confirmacao from public.confirmacoes_checklist
    where item_id = item.id and confirmado_por = perfil.id;
  end if;
  return to_jsonb(confirmacao);
end;
$$;

revoke all on function public.pp_salvar_passagem(text, text, jsonb) from public, anon;
revoke all on function public.pp_confirmar_item(text) from public, anon;
grant execute on function public.pp_salvar_passagem(text, text, jsonb) to authenticated;
grant execute on function public.pp_confirmar_item(text) to authenticated;

commit;
