import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profissional, setProfissional] = useState(null);
  const [loading, setLoading] = useState(true);

  async function loadProfissional(authId) {
    if (!authId) {
      setProfissional(null);
      return;
    }
    const { data, error } = await supabase
      .from("profissionais")
      .select("id, nome, email, funcao, auth_id, ativo, nivel_acesso")
      .eq("auth_id", authId)
      .single();

    if (error) {
      console.warn("Não foi possível carregar o profissional:", error.message);
      setProfissional(null);
    } else if (data?.ativo === false) {
      setProfissional(data);
      await supabase.auth.signOut();
      setProfissional(null);
    } else {
      setProfissional(data);
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      loadProfissional(session?.user?.id).finally(() => setLoading(false));
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      loadProfissional(session?.user?.id);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function signIn(email, senha) {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password: senha,
    });
    return { error };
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
