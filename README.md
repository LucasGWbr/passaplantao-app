# PassaPlantão

Aplicativo para a passagem de plantão de enfermagem em Android e iOS. A equipe consulta a última passagem de cada paciente, registra o turno atual e confirma o recebimento de cuidados críticos. O histórico permanece disponível para consulta.


## Como funciona

- **Profissional assistencial** seleciona um setor autorizado, consulta pacientes por leito, registra uma passagem e pode salvar um rascunho antes de finalizar.
- **Profissional que recebe o plantão** revisa os cuidados registrados por outra pessoa. Confirmar o recebimento indica ciência do cuidado. A execução da tarefa é uma etapa separada.
- **Gerente ou administrador** gerencia setores, quartos, leitos, funções, profissionais e acessos. A função profissional e o nível de acesso são independentes.

Uma passagem finalizada não pode ser editada. Enquanto houver algum cuidado crítico ativo sem confirmação em uma passagem finalizada ativa do paciente, o servidor bloqueia uma nova passagem e a finalização de rascunhos. A alta retira o paciente da lista de ativos e preserva o histórico.

## 1. Instalar o aplicativo no computador

Use [Git](https://git-scm.com/downloads), [Node.js 24](https://nodejs.org/) com npm e [Expo Go](https://expo.dev/go) compatível com o SDK 58 no celular. Para montar o backend, crie um projeto de teste no [Supabase](https://supabase.com/dashboard). É necessário acesso à internet.

```bash
git clone https://github.com/LucasGWbr/passaplantao-app.git
cd passaplantao-app
npm ci
```

Execute os demais comandos na raiz do projeto, onde está o arquivo `package.json`.

## 2. Preparar um Supabase vazio

> Use um projeto novo e isolado. O SQL abaixo cria as seis tabelas iniciais e já inclui os campos de identificação e acesso mencionados na antiga atualização de 05/11. Para atualizar um banco existente, confira as migrações já aplicadas e faça backup antes de qualquer alteração. Não recrie a base.

No **SQL Editor** do Supabase, abra uma consulta e execute o bloco inteiro. O Supabase já fornece os usuários e as funções de autenticação. O esquema em `tests/fixtures` simula esses recursos apenas para testes locais.

```sql
begin;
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
  cpf text, data_nascimento date, prontuario text, nome_mae text, genero text,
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
alter table public.setores enable row level security;
alter table public.profissionais enable row level security;
alter table public.profissional_setor enable row level security;
alter table public.pacientes enable row level security;
alter table public.passagens_plantao enable row level security;
alter table public.pendencias enable row level security;
commit;
```

Em seguida, abra cada arquivo da tabela, copie todo o conteúdo para uma nova consulta no **SQL Editor** e execute na ordem indicada. Se ocorrer um erro, resolva-o antes de avançar.

| Ordem | Arquivo | O que configura |
| --- | --- | --- |
| 1 | [20261028_pacientes_ativo.sql](database/20261028_pacientes_ativo.sql) | Pacientes ativos |
| 2 | [20261103_leitos_checklist.sql](database/20261103_leitos_checklist.sql) | Leitos, checklist e confirmações |
| 3 | [20261106_ficha_passagem_parcial.sql](database/20261106_ficha_passagem_parcial.sql) | Fichas e rascunhos |
| 4 | [20261108_finalizacao_passagem.sql](database/20261108_finalizacao_passagem.sql) | Proteção de registros finalizados |
| 5 | [20261108_fix_tipos_profissional.sql](database/20261108_fix_tipos_profissional.sql) | Comparação de identificadores UUID |
| 6 | [20261109_administracao_historico.sql](database/20261109_administracao_historico.sql) | Painel, histórico e políticas de acesso |
| 7 | [20261109_primeiro_admin.sql](database/20261109_primeiro_admin.sql) | Função para criar o primeiro administrador |
| 8 | [20261130_passagens_resilientes.sql](database/20261130_passagens_resilientes.sql) | Salvamento e confirmação com repetição segura |

## 3. Criar o primeiro acesso e publicar a função de funcionários

1. No Supabase, abra **Authentication → Users → Add user** e crie uma conta com e-mail confirmado e senha.
2. No **SQL Editor**, execute a chamada abaixo com o e-mail dessa conta. O resultado esperado é o UUID do perfil. Se já existir um gerente ou administrador ativo, use o painel do app para os próximos cadastros.

```sql
select public.pp_configurar_primeiro_admin('admin@example.com');
```

3. No terminal, substitua `SEU_PROJECT_REF` pelo identificador do projeto, disponível na URL do painel após `/project/`. Autorize a instalação da CLI pelo npm se solicitado.

```bash
npx supabase login
npx supabase functions deploy gerenciar-funcionarios --project-ref SEU_PROJECT_REF --no-verify-jwt
```

A [função de funcionários](supabase/functions/gerenciar-funcionarios/index.ts) valida o token via Supabase Auth e verifica a permissão de gestão. A opção acima segue a [configuração do projeto](supabase/config.toml). A listagem pode funcionar mesmo sem a função publicada. Para verificar a publicação, crie um funcionário no passo 6.

## 4. Conectar o aplicativo ao backend

Copie o modelo de configuração com o comando do seu terminal.

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
```

**Linux ou macOS**

```bash
cp .env.example .env
```

Abra o arquivo `.env` na raiz. No painel do Supabase, copie a URL do projeto e a chave pública `anon` do mesmo projeto. Substitua os dois exemplos e salve.

```dotenv
EXPO_PUBLIC_SUPABASE_URL=https://SEU_PROJECT_REF.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICA_ANON
```

As variáveis `EXPO_PUBLIC_*` ficam visíveis no aplicativo. Mantenha a chave `service_role` exclusivamente no servidor. Nunca inclua senhas, chaves secretas ou o arquivo `.env` em commits.

## 5. Abrir no celular

```bash
npm start
```

Conecte o celular e o computador à mesma rede Wi-Fi. No Android, leia o QR code pelo Expo Go. No iPhone, use a câmera. Mantenha o terminal aberto e entre com o e-mail e a senha cadastrados.

Para usar um emulador Android configurado, execute `npm run android`. No macOS com Xcode e simulador iOS, use `npm run ios`.

## 6. Validar a primeira passagem

1. Na seleção de setores, abra **Painel de administração**. Cadastre um setor de teste, um quarto e um leito nesse setor.
2. Em **Funcionários e acessos**, crie duas contas assistenciais com e-mails diferentes, função ativa, senha inicial e vínculo com o mesmo setor.
3. Entre com a primeira conta, selecione o setor e cadastre um paciente fictício no leito livre.
4. Abra o paciente, inicie uma passagem e inclua dois cuidados críticos. Salve como rascunho, reabra e finalize. Confira a passagem no histórico.
5. Verifique se o autor está impedido de confirmar os próprios cuidados. Entre com a segunda conta e confirme apenas um item. A nova passagem deve continuar bloqueada.
6. Confirme o segundo item. Sem outros críticos pendentes, a criação da próxima passagem deve estar liberada.

## Solução de problemas

| Sintoma | Como resolver |
| --- | --- |
| Supabase não configurado | Confira o nome do arquivo `.env` e as duas variáveis. Pare o Expo com Ctrl+C e rode `npx expo start --clear`. |
| O QR code não conecta | Confira a rede e a compatibilidade do Expo Go. Se a rede bloquear a comunicação entre dispositivos, tente `npx expo start --tunnel` em ambiente de teste. |
| Login funciona, mas não há setores | Verifique o perfil ativo, o vínculo com o setor e se o setor está ativo. Criar apenas o login no Auth não cria o vínculo. |
| Erro ao cadastrar funcionário | Em caso de 401, refaça o login. Para 403, confira o nível de acesso. Para 404, confira o projeto de destino e repita a publicação do passo 3. |
| Função `pp_salvar_passagem` ou `pp_confirmar_item` ausente | Confira se o app aponta para o banco correto e se a última migração do passo 2 terminou sem erros. |
| Conexão caiu durante uma confirmação | Reconecte, atualize a tela e confira o estado registrado antes de repetir a operação. |

## Arquitetura e testes

O app usa React Native com Expo e React Navigation. O Supabase Auth mantém a sessão, e o PostgreSQL aplica políticas de acesso por linha (RLS). O salvamento da passagem reúne os registros em uma transação para evitar gravações parciais.

| Local | Responsabilidade |
| --- | --- |
| [App.js](App.js), [context](src/context) e [navigation](src/navigation) | Inicialização, sessão e navegação |
| [screens](src/screens) e [components](src/components) | Telas e componentes compartilhados |
| [lib](src/lib) e [services](src/services) | Cliente Supabase, requisições e operações do app |
| [database](database) e [functions](supabase/functions) | Migrações, regras de negócio e gestão de contas |
| [tests](tests) | Testes automatizados com dados sintéticos |

Execute `npm test` após instalar as dependências. Sem PGlite, a suíte de PostgreSQL aparece como ignorada. Os comandos abaixo incluem o banco descartável sem salvar a dependência no projeto.

```bash
npm install --no-save --package-lock=false @electric-sql/pglite
npm test
```

Consulte o [roteiro de testes de conexão](docs/testes-conexao.md) para simular interrupções durante o salvamento e a confirmação.
