import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { deleteAsync } from 'expo-file-system/legacy';
import { carregarDadosRelatorio } from './relatorioDados';
import { montarRelatorioHtml } from '../utils/relatorioHtml';

const A4 = { width: 595, height: 842, margins: { top: 40, right: 40, bottom: 40, left: 40 } };

function imprimirNoNavegador(html, signal) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.title = 'Relatório de passagens de plantão';
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
    frame.style.cssText = 'position:fixed; width:0; height:0; border:0;';

    const remover = () => {
      signal?.removeEventListener('abort', cancelar);
      frame.remove();
    };
    const cancelar = () => { remover(); resolve(); };
    const falhar = (erro) => { remover(); reject(erro); };

    frame.addEventListener('load', () => {
      const janela = frame.contentWindow;
      try {
        janela.addEventListener('afterprint', remover, { once: true });
        janela.print();
        resolve();
      } catch (erro) {
        falhar(erro);
      }
    }, { once: true });
    frame.addEventListener('error', falhar, { once: true });
    signal?.addEventListener('abort', cancelar, { once: true });
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}

export async function gerarRelatorioPaciente(pacienteId, { signal } = {}) {
  const dados = await carregarDadosRelatorio(pacienteId);
  if (signal?.aborted) return;
  const html = montarRelatorioHtml(dados);

  let uri;
  try {
    if (Platform.OS === 'web') {
      // No navegador, expo-print imprime a página atual. O iframe contém somente o relatório.
      await imprimirNoNavegador(html, signal);
      return;
    }

    ({ uri } = await Print.printToFileAsync({ html, ...A4 }));
    if (!uri) throw new Error('Arquivo indisponível.');
    if (signal?.aborted) return;

    const podeCompartilhar = await Sharing.isAvailableAsync();
    if (signal?.aborted) return;
    if (podeCompartilhar) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Relatório de passagens de plantão' });
    } else {
      // O Android abre o diálogo antes de ler um PDF por URI. Use o HTML para liberar o cache com segurança.
      await Print.printAsync(Platform.OS === 'android' ? { html, ...A4 } : { uri });
    }
  } catch {
    throw new Error('Não foi possível abrir o relatório em PDF. Tente novamente.');
  } finally {
    if (uri) await deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
}
