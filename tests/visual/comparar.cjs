const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('node:assert/strict');
const out = path.resolve(process.env.PP_VISUAL_OUTPUT ?? 'work/visual-aprovado/capturas');
fs.mkdirSync(out, { recursive: true });
const url = 'http://127.0.0.1:' + (process.env.PP_VISUAL_PORT ?? '4175');
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
    args: ['--no-sandbox'],
  });
  const errors = [];
  const checks = [];
  const page = await browser.newPage({
    viewport: { width: 390, height: 1350 },
    timezoneId: 'America/Sao_Paulo',
  });
  page.on('pageerror', (e) => errors.push(e.message));
  async function abrir(query = '') {
    await page.goto(url + '/?' + query);
    await page.getByText('Helena Martins', { exact: true }).waitFor();
    await page.evaluate(() => document.fonts.ready);
  }
  async function semOverflow(nome) {
    const excessos = await page.evaluate(() =>
      [...document.querySelectorAll('[dir]')]
        .filter((el) => {
          const b = el.getBoundingClientRect();
          return (
            b.width > 0 &&
            (b.right > innerWidth + 1 || b.left < -1) &&
            getComputedStyle(el).position !== 'absolute'
          );
        })
        .map((el) => ({ texto: el.textContent.slice(0, 60), width: el.getBoundingClientRect().width })),
    );
    assert.deepEqual(excessos, [], nome);
    checks.push(nome);
  }
  for (const width of [360, 390, 430]) {
    await page.setViewportSize({ width, height: 1350 });
    for (const tema of ['branco', 'escuro']) {
      for (const tela of ['paciente', 'lista']) {
        await abrir(`tema=${tema}&tela=${tela}`);
        if (tela === 'paciente') {
          assert.equal(
            await page
              .getByText('Sem intercorrências. Checklist do turno recebido.', { exact: true })
              .count(),
            0,
          );
          assert.equal(await page.getByText('Nível de dependência', { exact: true }).count(), 0);
        }
        await semOverflow(`Sem transbordamento: ${tela}, ${tema}, ${width}`);
        await page.screenshot({ path: path.join(out, `app-${tela}-${tema}-${width}.png`) });
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 1350 });
  await abrir();
  await page.getByText('Ver formulário recebido', { exact: true }).click();
  await page.getByText('Nível de dependência', { exact: true }).waitFor();
  checks.push('Formulário recebido completo acessível por expansão');
  await page.getByText('Histórico da internação', { exact: true }).click();
  await page.getByText('Relatório da internação · PDF', { exact: true }).click();
  assert.equal(await page.evaluate(() => window.__pdfConsultado), true);
  checks.push('Histórico expande e chama o serviço de relatório (substituído por stub nesta QA)');
  await abrir('cenario=criticos');
  const iniciar = page.getByRole('button', { name: 'Iniciar passagem', exact: true });
  assert.equal(await iniciar.getAttribute('aria-disabled'), 'true');
  await page.getByText('Cuidado crítico antigo ainda pendente').waitFor();
  let receber = page.getByRole('button', { name: 'Confirmar recebimento', exact: true });
  await receber.first().click();
  await page.waitForFunction(() => document.body.innerText.includes('Recebido por Camila Martins'));
  assert.equal(await iniciar.getAttribute('aria-disabled'), 'true');
  await page.getByText('Cuidado crítico antigo ainda pendente').waitFor();
  await page.screenshot({ path: path.join(out, 'critico-parcial.png') });
  await page.getByRole('button', { name: 'Confirmar recebimento', exact: true }).last().click();
  await page.waitForFunction(
    () =>
      !document.querySelector('[aria-label="Iniciar passagem"][aria-disabled="true"]') &&
      !document.body.innerText.includes('Confirme todos os cuidados críticos anteriores para iniciar.'),
  );
  assert.notEqual(await iniciar.getAttribute('aria-disabled'), 'true');
  checks.push(
    'Dois críticos: bloqueio persiste após confirmação parcial e libera após todos; crítico antigo visível com histórico fechado',
  );
  await abrir('cenario=outro-rascunho');
  assert.equal(await page.getByText('Continuar registro', { exact: true }).count(), 0);
  checks.push('Rascunho alheio não aparece como editável no card atual');
  await abrir('cenario=finalizado');
  await page.getByText('Consultar registro finalizado', { exact: true }).click();
  assert.equal(await page.getByText('Editar passagem', { exact: true }).count(), 0);
  await page.screenshot({ path: path.join(out, 'finalizado.png') });
  checks.push('Registro finalizado identificado nesta sessão é somente leitura');
  await abrir();
  await page.getByText('Continuar registro', { exact: true }).click();
  await page.getByText('Estado geral', { exact: true }).waitFor();
  await page.getByText('Continuar para registro e cuidados', { exact: true }).click();
  await page.getByLabel('Registro do turno', { exact: true }).fill('Registro sintético revisado.');
  await page.getByText('Revisar passagem', { exact: true }).click();
  await page.getByText('Registro sintético revisado.', { exact: true }).waitFor();
  checks.push('Wizard real: rascunho → avaliação → registro → revisão, com preservação do texto');
  for (const tema of ['branco', 'escuro']) {
    await page.setViewportSize({ width: 320, height: 1350 });
    await abrir(`tema=${tema}`);
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('[dir="auto"]')) {
        const s = getComputedStyle(el);
        el.style.fontSize = parseFloat(s.fontSize) * 1.4 + 'px';
        el.style.lineHeight = parseFloat(s.lineHeight || s.fontSize) * 1.4 + 'px';
      }
    });
    await semOverflow(`Fonte ampliada 140% em 320: ${tema} (simulação web)`);
    await page.getByText('Continuar registro', { exact: true }).scrollIntoViewIfNeeded();
    const botao = await page.getByText('Continuar registro', { exact: true }).boundingBox();
    assert.ok(botao.y >= 0 && botao.y + botao.height <= 1350, 'Ação principal alcançável por rolagem');
    await page.screenshot({ path: path.join(out, `fonte-ampliada-${tema}-320.png`) });
  }
  // Regressão da marca em todas as telas com cabeçalho compartilhado.
  for (const tema of ['branco', 'escuro']) {
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 950 });
      for (const tela of ['setores', 'lista', 'paciente']) {
        await page.goto(url + '/?tema=' + tema + '&tela=' + tela);
        const nome = page.getByLabel('PassaPlantão', { exact: true });
        await nome.waitFor();
        await page.evaluate(() => document.fonts.ready);
        const geometria = await nome.evaluate((el) => {
          const desenho = el.previousElementSibling;
          return { texto: el.getBoundingClientRect().left, desenho: Math.max(...[...desenho.children].map((parte) => parte.getBoundingClientRect().right)) };
        });
        assert.ok(geometria.texto >= geometria.desenho + 4, 'Marca deve reservar espaço para o desenho rotacionado');
        await semOverflow(`Marca sem sobreposição: ${tela}, ${tema}, ${width}`);
        if (tela === 'setores' && width === 390) await page.screenshot({ path: path.join(out, `app-setores-${tema}-390.png`) });
      }
    }
  }
  // Referência aprovada: remover apenas moldura/status fictícios e ferramentas externas.
  const ref = await browser.newPage({ viewport: { width: 390, height: 1350 } });
  const exportado = fs.readFileSync(
    'docs/referencias-visuais/PassaPlantao_Visual_Aprovado/prototipo-aprovado.html',
    'utf8',
  );
  const entidades = { amp: '&', quot: '"', lt: '<', gt: '>' };
  const srcdoc = exportado
    .match(/data-srcdoc="([\s\S]*?)"/)[1]
    .replace(/&(#x[0-9a-f]+|#\d+|amp|quot|lt|gt);/gi, (_, e) =>
      e[0] === '#'
        ? String.fromCodePoint(parseInt(e.slice(e[1] === 'x' ? 2 : 1), e[1] === 'x' ? 16 : 10))
        : entidades[e],
    );
  const extraido = path.resolve('work/visual-aprovado/referencia.html');
  fs.writeFileSync(extraido, srcdoc);
  await ref.goto('file://' + extraido);
  const frame = ref;
  await frame.locator('#pp-turno').waitFor();
  await frame.addStyleTag({
    content:
      'html,body{margin:0!important;padding:0!important}#pp-turno{padding:0!important}#pp-turno *{animation:none!important;transition:none!important}.demo-tools,.bottom-caption,.statusbar{display:none!important}#pp-turno .device{border:0;border-radius:0;box-shadow:none;max-width:none;min-height:1350px;display:flex;flex-direction:column}#pp-turno main{flex:1}#pp-turno .app-header{padding-left:20px;padding-right:20px}',
  });
  // Inter local em ambos: elimina variação de fonte do host sem alterar medidas do protótipo.
  const familias = [
    [400, 'Regular'],
    [500, 'Medium'],
    [600, 'SemiBold'],
    [700, 'Bold'],
  ];
  const fontes = familias
    .map(([peso, nome]) => {
      const font = fs
        .readFileSync(`node_modules/@expo-google-fonts/inter/Inter_${peso}${nome}.ttf`)
        .toString('base64');
      return `@font-face{font-family:Inter;src:url(data:font/ttf;base64,${font});font-weight:${peso}}`;
    })
    .join('');
  await frame.addStyleTag({ content: fontes + '#pp-turno{font-family:Inter,system-ui,sans-serif}' });
  await frame.locator('.device').evaluate((el) => {
    el.style.setProperty('border-radius', '0', 'important');
    el.style.setProperty('border', '0', 'important');
  });
  for (const width of [360, 390, 430]) {
    await ref.setViewportSize({ width, height: 1350 });
    for (const tema of ['branco', 'escuro']) {
      await frame.locator(`button[data-theme="${tema}"]`).evaluate((el) => el.click());
      for (const tela of ['paciente', 'lista']) {
        if (tela === 'lista') await frame.locator('.bottomnav [data-go="lista"]').click();
        else
          await frame.evaluate(() => {
            const b = document.querySelector('[data-patient="0"]');
            if (b) b.click();
          });
        await frame.evaluate(() => document.fonts.ready);
        await ref.screenshot({ path: path.join(out, `referencia-${tela}-${tema}-${width}.png`) });
      }
    }
  }
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    path.join(out, 'verificacoes.json'),
    JSON.stringify(
      {
        checks,
        errosJavaScript: errors,
        observacao:
          'Renderização React Native Web de componentes reais com serviços isolados; não valida servidor nem dispositivo nativo.',
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ verificacoes: checks.length, erros: errors, capturas: out }));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
