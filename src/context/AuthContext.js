import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import { supabase } from "../lib/supabase";
import { mensagemErro, normalizarErro } from "../utils/erros";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profissional, setProfissional] = useState(null);
  const [loading, setLoading] = useState(true);
  const [erroPerfil, setErroPerfil] = useState(null);
  const recarregarPerfilRef = useRef(async () => {});

  useEffect(() => {
    let ativo = true;
    let authIdAtual = null;
    let eventoRecebido = false;
    let timer;

    const carregarProfissional = async (authId) => {
      try {
        if (!authId) return;
        const { data, error } = await supabase.from("profissionais")
          .select("id, nome, email, funcao, auth_id, ativo, nivel_acesso")
          .eq("auth_id", authId).single();
        if (error) throw error;
        if (!ativo || authId !== authIdAtual) return;
        setErroPerfil(null);
        if (data?.ativo === false) {
          setProfissional(null);
          const { error: erroSaida } = await supabase.auth.signOut();
          if (erroSaida) throw erroSaida;
        } else {
          setProfissional(data);
        }
      } catch (error) {
        // Uma falha de rede no refresh não deve desmontar o formulário aberto.
        if (ativo && authId === authIdAtual) setErroPerfil(mensagemErro(error));
      } finally {
        if (ativo && authId === authIdAtual) setLoading(false);
      }
    };
    recarregarPerfilRef.current = () => carregarProfissional(authIdAtual);

    const aplicarSession = (novaSession) => {
      if (!ativo) return;
      const authId = novaSession?.user?.id ?? null;
      authIdAtual = authId;
      setSession(novaSession);
      if (!authIdAtual) setErroPerfil(null);
      setProfissional((atual) => atual?.auth_id === authId ? atual : null);
      clearTimeout(timer);
      // Evita chamar o cliente Supabase dentro do lock do callback de autenticação.
      timer = setTimeout(() => { carregarProfissional(authId); }, 0);
    };

    supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      if (!eventoRecebido) aplicarSession(data?.session ?? null);
    }).catch((error) => {
      if (ativo) {
        console.warn(mensagemErro(error));
        setLoading(false);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, novaSession) => {
      eventoRecebido = true;
      aplicarSession(novaSession);
    });

    return () => {
      ativo = false;
      recarregarPerfilRef.current = async () => {};
      clearTimeout(timer);
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signIn(email, senha) {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
      return { error: error ? normalizarErro(error) : null };
    } catch (error) {
      return { error: normalizarErro(error) };
    }
  }

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }

  async function atualizarMeuPerfil({ nome, telefone }) {
    const authId = session?.user?.id;
    const { data, error } = await supabase.rpc('pp_atualizar_meu_perfil', {
      p_nome: nome,
      p_telefone: telefone,
    });
    if (error) throw error;
    setProfissional((atual) => atual?.auth_id === authId ? { ...atual, nome: data } : atual);
  }

  return (
    <AuthContext.Provider value={{ session, profissional, loading, signIn, signOut, atualizarMeuPerfil }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
