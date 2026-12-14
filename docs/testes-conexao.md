# Validação de passagens e perda de conexão

Use contas e pacientes de teste. A versão mobile depende de `database/20261130_passagens_resilientes.sql`, aplicada depois das migrações anteriores na ordem documentada em `database/README.md`.

## Testes automatizados

Os testes de banco usam PostgreSQL embarcado PGlite, em memória. Eles executam as migrações reais, RLS e triggers; a fixture fornece somente o esquema inicial e uma identidade Auth sintética. Não leem `.env` nem acessam o Supabase.

A proteção contra repetição usa metadados na coluna `operacoes_salvamento` da própria `passagens_plantao`, sem criar tabela. Reenviar uma operação aceita retorna a mesma passagem no estado atual; uma edição posterior não é desfeita. Os testes também verificam preservação das chaves antigas, isolamento entre contas e rejeição de alterações diretas desses metadados. A compatibilidade com uma tabela de recibos de versão anterior é testada em um cenário separado: ela é criada apenas pela fixture desse cenário, importada pela migração e preservada.

Para instalar a dependência opcional fora do repositório e executar no PowerShell:

```powershell
$dbTestRoot = Join-Path $env:TEMP 'passaplantao-db-tests'
npm.cmd install --prefix $dbTestRoot --no-audit --no-fund @electric-sql/pglite
$env:PGLITE_MODULE_PATH = Join-Path $dbTestRoot 'node_modules/@electric-sql/pglite'
node --test tests/passagens-database.test.cjs
```

Sem essa dependência, a suíte informa **SKIP**, que significa teste de banco **não executado**. A suíte cobre bloqueio parcial e histórico, tentativa por INSERT direto, finalização de rascunho existente, itens cancelados/arquivados/rotina, rollback integral, repetição de criação e edição, confirmação idempotente e permissões. PGlite não substitui testes de concorrência em múltiplas conexões PostgreSQL nem valida a interface nativa.

## Roteiro no iPhone

| Caso | Preparação e ação | Resultado esperado |
|---|---|---|
| Confirmação parcial | Conta A finaliza passagem com dois cuidados críticos. Conta B confirma apenas um. A tenta nova passagem. | Abertura bloqueada; tentativa direta ao servidor também deve ser recusada. Após B confirmar o segundo, nova passagem é permitida. |
| Item histórico | Em dados legados, mantenha um crítico sem confirmação em uma passagem anterior à última. Tente nova passagem. | O crítico histórico continua bloqueando. |
| Rascunho anterior | Abra dois rascunhos antes de finalizar qualquer um. Finalize um com crítico e tente finalizar o outro. | A segunda finalização é bloqueada até confirmar o crítico anterior. |
| Consulta sem internet | Ative modo avião antes de abrir pacientes ou detalhes; repita ao editar um rascunho. | Mensagem de falha de conexão e ação de nova tentativa. A falha não aparece como lista vazia nem autoriza salvar checklist incompleto. |
| Rede cai ao salvar | Preencha ficha, dependência e vários cuidados. Interrompa a conexão ao tocar em salvar/finalizar. | App permanece aberto, sem indicar sucesso. Se o aceite for incerto, os dados enviados ficam protegidos para repetir a mesma operação. |
| Resposta perdida | Em ambiente de desenvolvimento, permita que a requisição chegue ao banco e interrompa a resposta. Reconecte e repita. | Retorna o mesmo registro aceito. Há uma passagem e uma cópia de cada cuidado/pendência. Dependência do paciente faz parte da mesma transação. |
| Reenvio após outra edição | Em ambiente de desenvolvimento, preserve a chave e os dados de uma operação aceita. Edite ou finalize a passagem com outra operação e reenvie a operação antiga. | Retorna o mesmo registro no estado atual, sem desfazer a edição posterior e sem duplicar cuidados. |
| App reiniciado após falha | Após falha incerta no salvamento, feche o app e reabra a mesma conta e paciente. | A operação pendente pode ser recuperada e repetida sem gerar nova passagem. |
| Toques repetidos | Toque rapidamente várias vezes em salvar e em confirmar cuidado. | Uma operação de salvamento em andamento; confirmação sem linhas duplicadas. |
| Rede cai ao confirmar | Conta B tenta receber um cuidado de A e perde conexão durante a ação. | O app não marca sucesso antecipadamente. Após reconectar, atualizar ou retornar à tela, consulta o estado real no servidor. |
| Confirmação aceita, resposta perdida | Interrompa somente a resposta de confirmação e tente de novo. | A confirmação original é recuperada, preservando profissional e horário. |
| Rejeição definitiva | Tente confirmar o próprio cuidado ou salvar sem acesso ao setor. | Mensagem da regra correspondente, sem indicar sucesso nem contornar a proteção. |

Para simular resposta perdida de forma determinística, use um proxy de desenvolvimento capaz de interromper a resposta após encaminhar a requisição. Alternar modo avião manualmente pode derrubar a conexão antes ou depois do aceite; verifique a contagem e o estado no banco de teste após cada tentativa.
