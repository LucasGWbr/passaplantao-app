export const marca = {
  ameixa: '#392344',
  lima: '#DDF58C',
  lavanda: '#EBDCF2',
  sobreAmeixa: '#FFF6FF',
};

const acao = { action: marca.lima, onAction: marca.ameixa };

export const temas = {
  branco: {
    ...acao,
    bg: '#FFFFFF', surface: '#FFFFFF', text: '#302139', muted: '#514358',
    body: '#43344D', placeholder: '#5D4F65', border: '#E6DFEB', inputBorder: '#897B92',
    input: '#FAF8FC', soft: '#F2EDF6', bed: '#F5F1F8', primary: '#56396C',
    warning: '#8B3D18', warningBg: '#FFF0E5',
    danger: '#991B1B', dangerBg: '#FEE2E2', success: '#365419', successBg: '#EDF5DA',
    info: '#4A3D72', infoBg: '#EEE9FA',
    disabled: '#615369', disabledBg: '#ECE7EF',
    splashBg: '#FFFFFF', splashText: marca.ameixa, splashMuted: '#514358', splashLogo: '#56396C',
  },
  escuro: {
    ...acao,
    bg: '#211B28', surface: '#302738', text: '#F4EDF8', muted: '#BFB2C7',
    body: '#E1D4E8', placeholder: '#BFB2C7', border: '#51435B', inputBorder: '#96849F',
    input: '#302738', soft: '#403149', bed: '#211B28', primary: marca.lima,
    warning: '#FFC9A8', warningBg: '#4B3027',
    danger: '#FFB9C1', dangerBg: '#522B39', success: marca.lima, successBg: '#373E29',
    info: '#D9CBF8', infoBg: '#423452',
    disabled: '#C8BBD0', disabledBg: '#463A4E',
    splashBg: marca.ameixa, splashText: marca.sobreAmeixa, splashMuted: '#E1D4E8', splashLogo: marca.lima,
  },
};

export const fontes = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 13, md: 15, lg: 18, pill: 999 };

export const shadow = {
  shadowColor: marca.ameixa,
  shadowOpacity: 0.045,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 2,
};

const semAcento = (s = '') => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Retorna { cor, fundo, rotulo } para qualquer texto de estado_geral.
export function estadoVisual(estado, colors) {
  if (!estado) return { cor: colors.muted, fundo: colors.soft, rotulo: 'Sem avaliação' };
  const n = semAcento(estado);
  if (n.includes('estav')) return { cor: colors.primary, fundo: colors.soft, rotulo: estado };
  if (n.includes('critic') || n.includes('grave')) return { cor: colors.danger, fundo: colors.dangerBg, rotulo: estado };
  if (n.includes('atenc') || n.includes('observ')) return { cor: colors.warning, fundo: colors.warningBg, rotulo: estado };
  return { cor: colors.info, fundo: colors.infoBg, rotulo: estado };
}

export function formatData(d) {
  if (!d) return '';
  return new Date(d).toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}
