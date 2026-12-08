import { agruparFicha, fichaLabels, tituloFormulario } from './fichaLabels';

const DATA_HORA = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium', hourCycle: 'h23',
});
const PRIORIDADES = new Map([['critico', 'Crítico'], ['atencao', 'Atenção'], ['rotina', 'Rotina']]);
const STATUS_PENDENCIAS = new Map([['pendente', 'Em aberto'], ['concluida', 'Concluída']]);
const ENTIDADES_HTML = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function escapar(valor) {
  return String(valor ?? '').replace(/[&<>"']/g, (caractere) => ENTIDADES_HTML[caractere]);
}

function formatarData(valor) {
  if (valor == null || valor === '') return 'Sem data registrada';
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? String(valor) : DATA_HORA.format(data);
}

function agruparPor(registros, campo) {
  const grupos = new Map();
  for (const registro of registros) {
    const chave = String(registro[campo]);
    const grupo = grupos.get(chave) ?? [];
    grupo.push(registro);
    grupos.set(chave, grupo);
  }
  return grupos;
}

function detalhe(rotulo, valor) {
  if (valor == null || String(valor).trim() === '') return '';
  return `<div><dt>${escapar(rotulo)}</dt><dd>${escapar(valor)}</dd></div>`;
}

function formularioHtml(ficha, tipo, perfil) {
  const titulo = tituloFormulario(perfil, tipo);
  const campos = ficha && typeof ficha === 'object' && !Array.isArray(ficha) ? ficha : { resposta: ficha };
  const respostas = Object.fromEntries(Object.entries(campos).map(([campo, valor]) => [
    campo,
    valor && typeof valor === 'object' ? JSON.stringify(valor, null, 2) : valor,
  ]));
  const grupos = agruparFicha(respostas);

  return `<section>
    <h3>${escapar(titulo)}</h3>
    ${grupos.length ? grupos.map(({ titulo: grupo, campos: respostas }) => `
      <h4>${escapar(grupo)}</h4>
      <dl>${respostas.map(({ campo, rotulo, valor }) => {
        const nome = Object.hasOwn(fichaLabels, campo) ? rotulo : campo.replaceAll('_', ' ').trim() || campo;
        return detalhe(nome, valor);
      }).join('')}</dl>`).join('') : '<p>Nenhuma resposta registrada.</p>'}
  </section>`;
}

function checklistHtml(itens, confirmacoesPorItem, nomeProfissional) {
  return `<section>
    <h3>Checklist de cuidados</h3>
    ${itens.length ? `<ol>${itens.map((item) => {
      const confirmacoes = confirmacoesPorItem.get(String(item.id)) ?? [];
      const situacao = item.cancelado_em ? 'Cancelado' : confirmacoes.length ? 'Recebido' : 'Aguardando recebimento';
      const prioridade = PRIORIDADES.get(item.prioridade) ?? item.prioridade;
      return `<li class="registro">
        <p class="resposta">${escapar(item.descricao)}</p>
        <dl class="meta">
          ${detalhe('Situação', situacao)}
          ${detalhe('Prioridade', prioridade)}
          ${detalhe('Registrado por', nomeProfissional(item.registrado_por))}
          ${detalhe('Registrado em', formatarData(item.registrado_em))}
          ${item.atualizado_em && item.atualizado_em !== item.registrado_em ? detalhe('Atualizado em', formatarData(item.atualizado_em)) : ''}
          ${item.cancelado_em ? detalhe('Cancelado em', formatarData(item.cancelado_em)) : ''}
          ${item.cancelado_por != null ? detalhe('Cancelado por', nomeProfissional(item.cancelado_por)) : ''}
        </dl>
        ${confirmacoes.map((confirmacao) => `<p class="meta">Recebimento confirmado por ${escapar(nomeProfissional(confirmacao.confirmado_por))} em ${escapar(formatarData(confirmacao.confirmado_em))}.</p>`).join('')}
      </li>`;
    }).join('')}</ol>` : '<p>Nenhum cuidado registrado.</p>'}
  </section>`;
}

function pendenciasHtml(pendencias) {
  if (!pendencias.length) return '';
  return `<section><h3>Pendências</h3><ul>${pendencias.map(({ descricao, status }) => `<li class="registro">
    <p class="resposta">${escapar(descricao)}</p>
    <dl class="meta">${detalhe('Situação', STATUS_PENDENCIAS.get(status) ?? status)}</dl>
  </li>`).join('')}</ul></section>`;
}

export function montarRelatorioHtml({ paciente, passagens, itensChecklist, pendencias, confirmacoes, profissionais, geradoPor, geradoEm }) {
  const cuidadosPorPassagem = agruparPor(itensChecklist, 'passagem_id');
  const pendenciasPorPassagem = agruparPor(pendencias, 'passagem_id');
  const confirmacoesPorItem = agruparPor(confirmacoes, 'item_id');
  const nomes = new Map(profissionais.map(({ id, nome }) => [String(id), nome]));
  const nomeProfissional = (id) => nomes.get(String(id)) || (id != null && id !== '' ? `Profissional ID ${id}` : 'Sem profissional identificado');
  const identificacao = `<h2>Internação ${escapar(paciente.codigo_internacao)}</h2><dl>
    ${detalhe('Paciente', paciente.identificacao)}
    ${detalhe('Prontuário', paciente.prontuario)}
  </dl>`;
  const emissao = `<dl class="emissao">
    ${detalhe('Gerado por', geradoPor.nome)}
    ${detalhe('Função', geradoPor.funcao)}
    ${geradoPor.matricula ? detalhe('Matrícula', geradoPor.matricula) : detalhe('ID profissional', geradoPor.id)}
    ${detalhe('Data e hora da geração', `${formatarData(geradoEm)} (horário de Brasília)`)}
  </dl>`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <title>Relatório de passagens de plantão</title>
  <style>
    @page { size: A4; margin: 14mm; }
    body { margin: 0; color: #15212f; font: 10.5pt/1.45 Arial, sans-serif; overflow-wrap: break-word; overflow-wrap: anywhere; }
    h1, h2, h3, h4 { line-height: 1.2; page-break-after: avoid; break-after: avoid; white-space: pre-wrap; }
    h1 { margin: 0 0 12pt; font-size: 21pt; }
    h2 { margin: 0 0 7pt; font-size: 15pt; }
    h3 { margin: 13pt 0 4pt; font-size: 12pt; }
    h4 { margin: 8pt 0 4pt; font-size: 10.5pt; }
    p { margin: 0 0 4pt; orphans: 2; widows: 2; }
    dl { margin: 0 0 5pt; }
    dl div { margin-bottom: 3pt; }
    dt, dd { display: inline; white-space: pre-wrap; }
    dt { font-weight: bold; }
    dt::after { content: " · "; }
    dd { margin: 0; }
    ol, ul { margin: 0; padding-left: 16pt; }
    .passagem, footer { border-top: 1px solid #758292; margin-top: 16pt; padding-top: 10pt; }
    .emissao { margin-top: 8pt; }
    .meta { color: #3b4959; font-size: 9.5pt; }
    p.meta { white-space: pre-wrap; }
    .resposta { white-space: pre-wrap; }
    .registro + .registro { border-top: 1px solid #cbd2da; margin-top: 6pt; padding-top: 6pt; }
  </style>
</head>
<body>
  <header>
    <h1>PassaPlantão | Relatório de passagens de plantão</h1>
    ${identificacao}
    <dl>
      ${detalhe('Setor', paciente.setor)}
      ${detalhe('Leito', paciente.leito)}
      ${detalhe('Situação da internação', paciente.ativo === false ? 'Encerrada' : 'Em andamento')}
      ${paciente.data_alta ? detalhe('Encerramento', formatarData(paciente.data_alta)) : ''}
    </dl>
    ${emissao}
  </header>
  <main>
    ${passagens.length ? passagens.map((passagem) => {
      const chave = String(passagem.id);
      const situacao = passagem.rascunho === true ? 'Em preenchimento' : 'Finalizada';
      return `<article class="passagem">
        <h2>Passagem de ${escapar(formatarData(passagem.data_hora))}</h2>
        <dl>
          ${detalhe('Situação', passagem.ativo === false ? `Arquivada · ${situacao}` : situacao)}
          ${detalhe('Autor', nomeProfissional(passagem.profissional_id))}
          ${detalhe('Estado geral', passagem.estado_geral)}
        </dl>
        <section>
          <h3>Resumo do plantão</h3>
          <p class="resposta">${escapar(passagem.observacao || 'Nenhuma observação registrada.')}</p>
        </section>
        ${formularioHtml(passagem.ficha, passagem.tipo_ficha, passagem.perfil_formulario)}
        ${checklistHtml(cuidadosPorPassagem.get(chave) ?? [], confirmacoesPorItem, nomeProfissional)}
        ${pendenciasHtml(pendenciasPorPassagem.get(chave) ?? [])}
      </article>`;
    }).join('') : '<p>Nenhuma passagem de plantão registrada.</p>'}
  </main>
  <footer>
    <h2>Fim do relatório</h2>
    ${identificacao}
    ${emissao}
  </footer>
</body>
</html>`;
}
