# PassaPlantão — App Mobile

## Aplicar a atualização de 07/12/2026

1. No banco existente, que já recebeu `20261109_administracao_historico.sql`,
   execute **`database/20261207_atualizacao_completa.sql`** no SQL Editor do Supabase.
   Esse arquivo reúne relatórios, alertas, códigos de internação e formulários por
   função em uma única transação. Preserva registros, UUIDs, vínculos e respostas
   finalizadas, e não cria novas tabelas.
2. Nesta pasta do aplicativo, instale as dependências com `npm ci`.
3. Execute `npx expo start` e abra no Expo Go compatível com o SDK do projeto.
   Aplicativos instalados antes das novas bibliotecas de PDF precisam de nova build.

As migrações individuais abaixo documentam cada atividade. Para esta entrega,
o arquivo completo acima já inclui todas elas na ordem correta.

Validações feitas: testes automatizados do aplicativo, regressões com dados
sintéticos em PostgreSQL 16 e geração dos pacotes JavaScript Android/iOS.
Ainda é necessário validar no celular a apresentação dos avisos, os formulários
por função e o fluxo de salvar/compartilhar/imprimir o PDF. A atualização do banco
de produção é uma etapa de implantação separada da implementação.

## Atualização de leitos, checklist e funcionários

Antes de usar as telas novas, aplique [`database/20261103_leitos_checklist.sql`](database/20261103_leitos_checklist.sql) no SQL Editor do Supabase e publique a Edge Function `gerenciar-funcionarios` conforme [`database/README.md`](database/README.md). A migração converte os leitos textuais existentes, cria as tabelas do checklist e mantém as confirmações sem atualização ou exclusão.

App em React Native (Expo) + Supabase para registro da passagem de plantão de enfermagem.

## Relatório PDF do paciente

Na tela de detalhes do paciente, use **Gerar relatório PDF**. O documento A4 reúne
as passagens em ordem cronológica, respostas dos formulários, checklists,
confirmações de recebimento e pendências. Rascunhos e registros arquivados são
identificados no relatório. Pacientes com atendimento encerrado também podem ser
consultados pela lista de inativos.

A identificação do profissional que gerou o documento e a data/hora de Brasília
aparecem no início e no fim. Os dados são consultados novamente ao gerar o PDF,
usando a sessão autenticada e as permissões por setor.

Antes de usar, aplique `database/20261207_relatorio_historico.sql` no SQL Editor do
Supabase, após a migração de administração de 09/11. Ela permite ler os itens de
registros arquivados no setor autorizado, sem alterar as regras de escrita.
O app bloqueia a exportação quando essa migração não está disponível, evitando
relatórios incompletos. Nenhuma tabela é criada.

Instale as dependências com `npm ci` e execute `npx expo start`. Em uma build
instalada anterior à inclusão das bibliotecas de PDF, gere uma nova build. No
Android/iOS, o fluxo abre as opções do sistema para salvar/compartilhar o PDF;
quando o compartilhamento não está disponível, abre a impressão. No navegador,
abre a impressão do documento, onde é possível salvar como PDF.

Validação automatizada: `node --test tests/*.test.cjs`. Confirme também em um
celular a geração, o salvamento/compartilhamento e a impressão de um histórico
com várias páginas, inclusive respostas longas, checklists recebidos e cancelados.

## Alertas no fim do plantão

Aplique `database/20261207_alertas_plantao.sql` após a migração de relatórios.
Entre **06h e 07h** e entre **18h e 19h**, no horário de Brasília, o aplicativo
avisa sobre internações ativas sem passagem finalizada no turno. Rascunhos e
passagens arquivadas não contam como uma passagem finalizada disponível.
A lista respeita os setores aos quais o profissional tem acesso.

A verificação ocorre ao entrar no sistema, voltar ao aplicativo e a cada minuto
enquanto ele está aberto. Depois de fechar o aviso, ele não se repete durante o
mesmo período de uso; ao voltar do segundo plano, a situação é consultada novamente.
Não são usadas notificações. Se a consulta falhar, o app oferece nova tentativa.

O banco registra `passagens_plantao.finalizada_em` no momento da finalização,
inclusive quando o rascunho começou em outro turno. Esse horário não é escolhido
pelo celular. Para passagens anteriores à migração, o alerta usa `data_hora`,
pois o instante original de finalização não foi registrado.

## Identificação por internação

Aplique `database/20261207_internacoes.sql` após a migração de alertas.
Cada registro recebe um código único, como **INT-1**, gerado no banco.
Os registros anteriores recebem códigos sem alterar seus UUIDs ou suas passagens.
Nos cards da lista, dos detalhes e dos alertas, o nome do paciente aparece primeiro,
maior e em destaque. O código da internação aparece abaixo, como informação secundária,
e continua disponível na busca e nos relatórios.

Uma nova internação do mesmo paciente deve ser criada como novo registro, mesmo
com nome e documentos iguais. O atendimento encerrado permanece no histórico e
não pode ser reativado nem ter seu código alterado. A numeração pode ter lacunas,
pois não reutiliza códigos consumidos por transações canceladas.

## Formulários por função profissional

Aplique `database/20261207_formularios_por_funcao.sql` depois da migração de internações.
O formulário é determinado pela função profissional cadastrada, independentemente
do nível administrativo do usuário:

- **Técnico de enfermagem:** ficha clínica/cirúrgica ou obstétrica, observações e
  checklist, sem estado geral e sem nível de dependência.
- **Enfermeiro:** mesma base de ficha, com estado geral e nível de dependência.

O servidor valida a função em cada gravação. Funções não reconhecidas precisam ser
ajustadas no cadastro do profissional antes de preencher novas passagens. Acesso
de gerente/administrador, sozinho, não habilita um formulário assistencial.

Cada passagem nova guarda seu tipo de formulário. A dependência informada pelo
enfermeiro fica na própria ficha e sua gravação atualiza a classificação da
internação quando o profissional seleciona explicitamente um nível, na mesma
transação da passagem. Salvar outras respostas ou finalizar um rascunho antigo
não substitui uma classificação posterior feita por outro enfermeiro.
Se a gravação dessa passagem falhar,
a alteração da classificação também é revertida.

A lista de internações mantém a última avaliação clínica finalizada separada da
última passagem: um registro técnico mais recente não apaga um estado crítico já
registrado em avaliação anterior.

Passagens finalizadas anteriores permanecem como formulários legados, com suas
respostas originais. Um rascunho já identificado como de enfermeiro ou de técnico
mantém esse tipo; após mudança de função, o autor pode arquivá-lo e criar uma
nova passagem adequada à função atual. Arquivar preserva as respostas e o histórico.

## O que já está pronto nesta sprint

- **Telas**: Login, Setores, Pacientes (por setor), Detalhes do paciente (última passagem + histórico + pendências), Nova passagem de plantão.
- **CRUD funcionando**:
  - **Create**: nova passagem de plantão + pendências.
  - **Read**: setores, pacientes, histórico de passagens, pendências.
  - **Update**: marcar pendência como concluída/pendente.
  - **Delete**: excluir pendência.
- **Autenticação** via Supabase Auth (email/senha), sessão persistida no dispositivo.

## 1. Criar o projeto no Supabase

1. Crie uma conta e um novo projeto em [supabase.com](https://supabase.com).
2. No painel do projeto, vá em **SQL Editor** → cole o conteúdo de `supabase/schema.sql` → **Run**.
   Isso cria as tabelas, as políticas de RLS e já insere um setor "UTI" e dois pacientes de exemplo.
3. Vá em **Authentication → Users → Add user** e crie um usuário de teste (email + senha).
4. Copie o **UUID** desse usuário (aparece na lista de usuários).
5. Volte ao **SQL Editor** e rode o bloco comentado no final de `schema.sql`, substituindo pelo UUID e email do usuário criado — isso cria o registro do profissional e vincula ele ao setor "UTI".
6. Em **Project Settings → API**, copie a **Project URL** e a **anon public key**.

## 2. Configurar o app

```bash
cp .env.example .env
```

Edite `.env` e cole a URL e a anon key do seu projeto Supabase:

```
EXPO_PUBLIC_SUPABASE_URL=https://SEU-PROJETO.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=sua-anon-key-aqui
```

## 3. Instalar e executar

```bash
npm install
npx expo start
```

Escaneie o QR code com o app **Expo Go** (Android/iOS) ou pressione `a`/`i` no terminal para abrir num emulador.

Faça login com o email/senha do usuário que você criou no passo 1.

## Estrutura do projeto

```
App.js                          ponto de entrada
src/
  lib/supabase.js                cliente do Supabase
  context/AuthContext.js         sessão + dados do profissional logado
  navigation/AppNavigator.js     troca entre stack de login e stack principal
  screens/
    LoginScreen.js
    SetoresScreen.js
    PacientesScreen.js
    PacienteDetalhesScreen.js
    NovaPassagemScreen.js
supabase/schema.sql              schema completo do banco (rodar no Supabase)
```

## Próximos passos (sprints seguintes, conforme o roadmap)

- Tela de histórico geral (não só por paciente).
- Filtros e busca de pacientes.
- Tela de gestão de setores/pacientes (cadastro), hoje só via SQL/painel do Supabase.
- Testes de ponta a ponta e ajustes de usabilidade.
