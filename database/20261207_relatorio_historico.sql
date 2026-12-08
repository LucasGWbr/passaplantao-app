-- Execute após 20261109_administracao_historico.sql.
-- Permite leitura completa do histórico arquivado somente nos setores autorizados.
-- As regras de inserção/alteração e os helpers usados na escrita não são alterados.
begin;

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

commit;
