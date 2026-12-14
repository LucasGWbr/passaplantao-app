# Especificação de implementação — foco no turno

## Objetivo e precedência

Implementar a composição do protótipo aprovado, não apenas suas cores.
Para aparência: comportamento visível e CSS deste pacote são a referência; esta especificação explicita as adaptações para produção.
Para regras clínicas, autorização e persistência: valem os serviços, permissões e regras atuais do aplicativo. O JavaScript do protótipo simula tudo localmente.
Se houver incompatibilidade, explicar a divergência e propor a menor adaptação; não reinventar a tela silenciosamente.

## Hierarquia obrigatória na tela do paciente

Ordem vertical:
1. Marca à esquerda; acesso ao perfil à direita.
2. Voltar à lista/setor e etiqueta do leito.
3. Nome do paciente em destaque; idade e código da internação em segundo plano. Ações da internação em acesso secundário.
4. Rótulo “Continuidade do cuidado”.
5. Passagem anterior aberta, ocupando a área principal.
6. Separador discreto ligando o cuidado recebido ao registro atual.
7. Plantão atual com rascunho, status e ação contextual.
8. Histórico da internação recolhido por padrão.
9. Navegação inferior: Pacientes, Setores e Perfil.

Não substituir a hierarquia por uma lista de cards equivalentes para todas as passagens.
Não colocar o histórico acima do registro atual nem usar o mesmo destaque visual da passagem anterior.

## Passagem anterior

- Card com topo ameixa #392344 nos dois temas; cantos 23; corpo na superfície do tema.
- Topo: “O QUE VOCÊ RECEBEU”, “Passagem anterior”, indicação de finalizada, autor/função/data reais.
- Corpo: última avaliação de enfermagem identificada, resumo do turno, cuidados e recebimento por item.
- Lista de cuidados com linhas leves; ícone de recebido ou pendente; descrição em destaque; prioridade e autoria do recebimento como metadados.
- “Confirmar recebimento” por item autorizado. Recebimento não equivale a conclusão do cuidado.
- Formulário completo dentro de “Ver formulário recebido”, recolhido até solicitação.
- Não disponibilizar edição de passagem finalizada.
- “Anterior” deve usar o registro finalizado correto para o contexto do paciente, respeitando a ordenação/critério temporal do aplicativo. Não incluir rascunho como passagem anterior.
- Avaliação de enfermagem pode vir de registro diferente da última passagem técnica. Preservar essa distinção e informar sua origem/data quando necessário.
- Cuidados críticos mais antigos ainda não recebidos não podem sumir ao recolher histórico. Preservar a sinalização e o bloqueio existente, indicando a origem quando necessário.

## Plantão atual

- Card próprio abaixo da anterior, sem outro card contornando os dois.
- Fundo branco: #F3F8E9; borda #CFDCAF. Escuro: #303727; borda #596C3C. Cantos 21; padding 18/19.
- Título “Seu plantão atual”; autor e horário reais; etiqueta de status.
- Sem registro: “Não iniciada” e “Iniciar passagem”.
- Rascunho próprio: “Em preenchimento”, resumo, data de salvamento e “Continuar registro”.
- Finalizado: etiqueta “Finalizada” e “Consultar registro finalizado”, somente leitura.
- Usar os critérios atuais de paciente, autoria, período e função para selecionar o registro. Não tratar qualquer registro recente como o plantão atual nem mostrar o rascunho de outra pessoa como editável.
- Item crítico pendente: indisponibilizar a ação conforme regra existente, com motivo visível. Confirmar só parte não deve liberar se houver outro crítico pendente.
- Preferir ação larga dentro do card; não retomar o FAB no canto como única ação principal desta tela.
- Rotina e Atenção não ganham regra nova de bloqueio: preservar a regra real do servidor.

## Histórico

- Linha discreta, ícone, título, quantidade real e chevron, recolhida inicialmente.
- Ao abrir, linhas compactas com data, autor e detalhes sob demanda.
- Excluir os registros já apresentados como anterior/atual da listagem histórica para evitar duplicação, respeitando o modelo real de registros.
- Preservar consulta de todas as passagens, formulários e autoria.
- Relatório PDF permanece acessível nesse contexto secundário e continua usando o serviço real.
- Exportação fictícia do HTML não substitui a implementação de PDF existente.

## Lista de pacientes

- Marca à esquerda e avatar à direita; saudação e data legíveis.
- Setor e turno apresentados compactamente, sem um banner grande substituindo o conteúdo principal.
- Nome e leito dominam o topo de cada card; código/idade são secundários.
- Parte inferior dividida visualmente em duas colunas: “Anterior” e “Plantão atual”.
- Anterior: status de recebimento e horário reais. Atual: não iniciado, em preenchimento ou finalizado.
- Sem botões Editar/Alta/Óbito em todos os cards: realocar essas ações para os dados da internação, mantendo-as acessíveis às permissões existentes.
- Preservar busca por nome/ID/leito e filtros de internações ativas/encerradas existentes. O protótipo mostra só uma amostra de filtros; não excluir os demais sem pedido.
- Nova internação é ação secundária visível, distinta do registro de passagem.
- Contagens e filtros reais; não hardcodar os três pacientes fictícios.

## Formulário e demais telas

- Manter wizard em etapas, rascunho, revisão e finalização definitiva.
- Campos do formulário real devem ser preservados. A demonstração reduzida não autoriza eliminar perguntas, prioridades, tipos de ficha, observações ou dependência.
- Estado geral e nível de dependência apenas para enfermeiro, conforme regra existente.
- Função do profissional vem do cadastro; o seletor de função da demonstração não deve ir para o produto como forma de alterar permissão.
- Na demonstração, sair do editor simula preservar um rascunho. No app, seguir o mecanismo de salvamento real; preservar dados e não anunciar salvamento sem resposta do servidor.
- Manter teclado acessível e rolagem até o campo e botão; não reduzir a fonte para caber.
- Manter a seleção de setores, perfil e administração já existentes, adaptando a linguagem visual sem eliminar funcionalidades.
- A abertura animada existente deve ser preservada, com preferência de redução de movimento e cores dos temas.

## Tipografia, cores e geometria

- Consultar `estilo-aprovado.css`: é a referência exata, inclusive estados hover/pressionado e transições.
- Branco com fundo suavemente lavanda #F8F6FA e superfícies #FFFFFF, conforme último protótipo aprovado.
- Texto principal #302139 e secundário #514358 no branco; títulos precisam de cor explícita.
- Escuro: fundo #211B28, superfície #302738, texto #F4EDF8 e secundário #C7B9CF.
- Ação principal lima #DDF58C com texto ameixa #392344 nos dois temas.
- Nome do paciente 29 (26 em largura muito estreita), nome nos cards 18, título da passagem anterior 22, título do plantão atual 18, corpo 14–16, metadados 12–13.
- Escalas equivalentes em unidades lógicas nativas; respeitar font scaling. Ajustar o fluxo para evitar corte e sobreposição.
- Espaçamento lateral principal 20; corpo da passagem anterior 18/19; cards da lista 18; gap de 12 na lista.
- Evitar sombras fortes, bordas laterais de status e múltiplos cards aninhados.
- Ícones de traço com família consistente. Preferir a biblioteca já presente; se necessária outra, justificar e instalar versão compatível. Não representar ícones por emojis.
- O protótipo contém moldura e barra de status fictícias. Não implementá-las dentro do app nativo: usar safe areas e barra de sistema reais.
- Largura máxima 430 é a moldura de demonstração. No app usar dimensões flexíveis, telefone/tablet e safe areas.
- Transições discretas próximas de 160–280 ms; respeitar redução de movimento. A animação não pode atrasar tarefas frequentes.

## Arquivos existentes para adaptação

| Arquivo | Responsabilidade |
|---|---|
| src/theme.js | Tokens dos dois temas, raios e tipografia |
| src/context/TemaContext.js | Seleção/persistência do tema e redução de movimento |
| src/screens/PacientesScreen.js | Cabeçalho e novos cards Anterior/Atual; filtros e busca |
| src/screens/PacienteDetalhesScreen.js | Ordem anterior → atual → histórico; seleção correta dos registros |
| src/components/PassagemCard.js | Reaproveitar lógica de cuidados; separar apresentação principal e histórica se necessário |
| src/screens/NovaPassagemScreen.js | Wizard real, campos e rascunho com o estilo aprovado |
| src/navigation/AppNavigator.js | Navegação inferior Pacientes/Setores/Perfil, preservando stacks e retornos |
| src/components/Marca.js e AvatarPerfil.js | Marca e avatar alinhados como no protótipo |
| src/components/Abertura.js | Preservar abertura aprovada |
| src/screens/PerfilScreen.js e SetoresScreen.js | Integrar as rotas existentes à navegação |
| src/components/FormScrollView.js | Preservar tratamento do teclado e safe areas |
| src/services/api.js e serviços de relatórios | Preservar contratos, autorizações e operações reais |

Nomes sugeridos para novos componentes, se a separação ajudar: `PassagemAnterior`, `PlantaoAtual`, `HistoricoPassagens` e `PacienteCard`. Não é obrigatório criar todos; evitar duplicação de lógica.

## Verificação e critérios de aceite

- [ ] Comparar visualmente o protótipo e a implementação com os mesmos dados fictícios em ambiente isolado de demonstração/teste.
- [ ] Capturas em branco e escuro nas larguras 360, 390 e 430, ou dispositivos equivalentes; largura menor e fonte ampliada sem corte.
- [ ] Nome do paciente maior que o código; anterior aberta e dominante; atual logo abaixo; histórico fechado.
- [ ] Não há lista histórica competindo com a leitura da passagem anterior.
- [ ] Lista mostra Anterior/Atual sem ações administrativas em cada card.
- [ ] Recebimento por outro profissional, confirmação parcial e bloqueio crítico permanecem corretos.
- [ ] Cuidados pendentes de registros anteriores continuam acessíveis e sinalizados.
- [ ] Rascunho próprio continua editável; rascunhos de outros e finalizados não ganham edição.
- [ ] Finalização só confirma sucesso após aceite do servidor e mantém rastreabilidade.
- [ ] Perfil técnico/enfermeiro, internação, filtros e PDF continuam funcionando.
- [ ] Sem problemas de teclado/safe area; contraste calculado dos pares usados.
- [ ] Redução de movimento respeitada; temas persistem.
- [ ] Executar os testes existentes pertinentes; testes de lógica não substituem comparação visual.
- [ ] Relatar arquivos alterados, validações feitas e limitações; não alegar fidelidade validada se não houve renderização comparável.

Nenhum desses critérios foi certificado para a implementação nativa nesta conversa. São critérios para a nova implementação.
