import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { temas } from '../theme.js';

const CHAVE_TEMA = 'passaplantao:tema';
const TemaContext = createContext(null);

export function TemaProvider({ children }) {
  const [tema, setTema] = useState(null);
  const [movimentoReduzido, setMovimentoReduzido] = useState(null);

  useEffect(() => {
    let ativo = true;
    let recebeuEvento = false;
    const inscricao = AccessibilityInfo.addEventListener('reduceMotionChanged', (valor) => {
      recebeuEvento = true;
      setMovimentoReduzido(valor);
    });
    AccessibilityInfo.isReduceMotionEnabled().then((valor) => {
      if (ativo && !recebeuEvento) setMovimentoReduzido(valor);
    }, () => {
      if (ativo && !recebeuEvento) setMovimentoReduzido(true);
    });
    AsyncStorage.getItem(CHAVE_TEMA).catch(() => null).then((valor) => {
      if (ativo) setTema(valor === 'escuro' ? 'escuro' : 'branco');
    });
    return () => {
      ativo = false;
      inscricao.remove();
    };
  }, []);

  function escolherTema(valor) {
    setTema(valor);
    AsyncStorage.setItem(CHAVE_TEMA, valor).catch(() => {});
  }

  return (
    <TemaContext.Provider value={{ tema, colors: temas[tema ?? 'branco'], movimentoReduzido, escolherTema }}>
      {children}
    </TemaContext.Provider>
  );
}

export function useTema(criarEstilos) {
  const contexto = useContext(TemaContext);
  const { colors } = contexto;
  const estilos = useMemo(() => criarEstilos?.(colors), [criarEstilos, colors]);
  return { ...contexto, estilos };
}
