begin;

create table if not exists public.profissional_contato (
  profissional_id uuid primary key references public.profissionais(id),
  telefone text check (char_length(telefone) between 1 and 32)
);

alter table public.profissional_contato enable row level security;
revoke all on public.profissional_contato from public, anon, authenticated;
grant select on public.profissional_contato to authenticated;

drop policy if exists profissional_contato_proprio on public.profissional_contato;
create policy profissional_contato_proprio on public.profissional_contato for select to authenticated
using (exists (
  select 1 from public.profissionais p
  where p.id = profissional_id and p.auth_id = auth.uid() and p.ativo
));

create or replace function public.pp_atualizar_meu_perfil(p_nome text, p_telefone text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  profissional uuid;
  nome_limpo text := btrim(coalesce(p_nome, ''));
  telefone_limpo text := nullif(btrim(coalesce(p_telefone, '')), '');
begin
  if nome_limpo = '' or char_length(nome_limpo) > 120 then
    raise exception 'Informe um nome de até 120 caracteres.' using errcode = '22023';
  end if;
  if char_length(telefone_limpo) > 32 or telefone_limpo !~ '^[+0-9() .-]+$'
     or telefone_limpo !~ '[0-9]' then
    raise exception 'Informe um telefone válido.' using errcode = '22023';
  end if;

  update public.profissionais
  set nome = nome_limpo
  where auth_id = auth.uid() and ativo
  returning id into profissional;

  if not found then
    raise exception 'Perfil profissional ativo não encontrado.' using errcode = '42501';
  end if;

  insert into public.profissional_contato (profissional_id, telefone)
  values (profissional, telefone_limpo)
  on conflict (profissional_id) do update set telefone = excluded.telefone;

  return nome_limpo;
end;
$$;

revoke all on function public.pp_atualizar_meu_perfil(text, text) from public, anon, authenticated;
grant execute on function public.pp_atualizar_meu_perfil(text, text) to authenticated;

commit;
