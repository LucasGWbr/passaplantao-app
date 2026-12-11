# PassaPlantão — referência visual aprovada

Aprovado por Lucas Weber em 11/12/2026, nesta conversa: “está perfeito assim”.
Este pacote registra o último protótipo: foco na passagem anterior e no plantão atual.
Substitui as versões iniciais PassaPlantao_Tema_Branco.html e PassaPlantao_Tema_Escuro.html como referência de composição visual. Preserva a identidade ameixa/lima e os dois temas.

## Como usar

1. Extrair esta pasta em `docs/referencias-visuais/PassaPlantao_Visual_Aprovado` no projeto.
2. Abrir `prototipo-aprovado.html` no navegador e experimentar todos os estados. Os ícones usam Lucide por CDN e dependem de internet nessa exportação; nenhuma informação do app é consultada.
3. Pedir ao Codex para ler este arquivo, `ESPECIFICACAO.md`, `estilo-aprovado.css` e `tokens-visuais.json` antes de implementar.
4. Usar `PROMPT-NOVO-CHAT.txt` como mensagem inicial.

## Arquivos

- `prototipo-aprovado.html`: demonstração navegável exportada, com estado inicial da paciente Helena; temas branco e escuro.
- `estilo-aprovado.css`: CSS original, sem codificação do iframe, para consultar medidas e hierarquia.
- `interacoes-demonstracao.js`: comportamento da demonstração. Usar para compreender estados; não transplantar dados fictícios ou persistência simulada para produção.
- `tokens-visuais.json`: cores e escalas extraídas da referência.
- `ESPECIFICACAO.md`: prioridades visuais, mapeamento de arquivos e critérios de aceite.
- `PROMPT-NOVO-CHAT.txt`: instrução para a implementação.
- `contrastes-verificados.json`: pares de cores verificados por cálculo.
- `integridade.json`: hashes SHA-256 dos arquivos deste pacote.

## Contexto técnico

Projeto: https://github.com/LucasGWbr/passaplantao-app
Caminho informado: `C:\Users\lucas\IdeaProjects\passaplantao-app`.
Base examinada: branch `feat/relatorios-alertas-internacoes`, commit `f6a60445466b268079f8816aabfdd0ef886e6305`.
A main examinada ainda usava o tema azul. Identificar a branch local antes de implementar; não presumir que main contém o redesign.
A versão local pode ter evoluído. Preservar alterações atuais e adaptar os componentes existentes; não retornar automaticamente ao commit examinado.

## Limites da referência

HTML demonstra aparência e navegação; a implementação final é React Native/Expo.
Os nomes, IDs, horários, avaliações, número de pacientes e histórico são fictícios.
A ficha foi reduzida para demonstrar estilo. Todos os campos clínicos e as variações por função existentes no aplicativo devem ser preservados.
O pacote não contém código do backend nem altera o repositório.
Validação realizada: sintaxe JavaScript, comportamentos em DOM e contraste dos pares listados. Não houve captura de renderização em navegador ou validação em dispositivo nativo.
Abertura animada não é redesenhada por este pacote: preservar a implementação existente aprovada.
