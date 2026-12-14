# Validação do visual aprovado

`npm test` executa as verificações de serviços, formulários, internações, relatórios, teclado e seleção de registros.

`npm run test:visual` compila as telas reais com React Native Web, inicia um servidor local de QA, executa o Chromium e encerra o servidor. Requer Chrome instalado; `CHROME_PATH` pode apontar para outro executável compatível. Use `PP_VISUAL_PORT` para mudar a porta (padrão 4180) e `PP_VISUAL_OUTPUT` para escolher a pasta de capturas (padrão `work/visual-aprovado/capturas`).

O build de QA substitui exclusivamente serviços e autenticação por `dados.js`. Essa resolução está em `servir.cjs`, fora da configuração de produção. Nenhum dado fictício é importado por `App.js`, `src/` ou pelo build Expo normal. Não há chamadas ao Supabase nesta validação visual.

As capturas incluem paciente e lista nos temas branco/escuro em 360, 390 e 430 px. A tela de setores também é renderizada, e a marca é verificada geometricamente para evitar sobreposição em setores, lista e detalhes, nos dois temas e nas larguras 320, 390 e 430 px. Há cenários para confirmação parcial, crítico antigo, rascunho de outro profissional, registro finalizado e o wizard real. A fonte ampliada em 320 px é uma simulação web de 140%, com verificação de rolagem até a ação principal.

A referência é extraída do HTML aprovado sem alterar o pacote. São removidos moldura e status fictícios, ferramentas externas e transições para uma captura estável. A altura da área de demonstração é alinhada ao viewport de 1350 px e Inter é carregada localmente em ambos. O conteúdo, as medidas internas e as interações do protótipo permanecem.

Isso não certifica teclado, safe areas, font scaling nem renderização em Android/iOS. Os serviços reais de confirmação, autorização e exportação devem ser verificados em uma instalação de homologação. A compilação Expo das três plataformas é uma verificação separada.
