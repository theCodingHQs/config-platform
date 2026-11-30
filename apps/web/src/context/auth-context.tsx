import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  fetchMe,
  login as apiLogin,
  signup as apiSignup,
  logout as apiLogout,
  acceptInvite as apiAcceptInvite,
  fetchCsrfToken,
  type CurrentUser,
} from '../api/client';

interface AuthContextType {
  user: CurrentUser | null;
  loading: boolean;
  login: (email: string, pass: string) => Promise<CurrentUser>;
  signup: (email: string, pass: string, tenantName?: string) => Promise<CurrentUser>;
  acceptInvite: (token: string, email: string, pass: string) => Promise<CurrentUser>;
  logout: () => Promise<void>;
  refetchUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);

  const checkAuth = async () => {
    try {
      await fetchCsrfToken();
      const me = await fetchMe();
      setUser(me);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkAuth();
  }, []);

  // The sign-in replies carry only the basics; /auth/me adds platform admin, theme and date settings
  const signedIn = async (basic: CurrentUser) => {
    const full = (await fetchMe()) ?? basic;
    setUser(full);
    return full;
  };

  const login = async (email: string, pass: string) => signedIn(await apiLogin(email, pass));

  const signup = async (email: string, pass: string, tenantName?: string) =>
    signedIn(await apiSignup(email, pass, tenantName));

  const acceptInvite = async (token: string, email: string, pass: string) =>
    signedIn(await apiAcceptInvite(token, email, pass));

  const logout = async () => {
    await apiLogout();
    setUser(null);
  };

  const refetchUser = async () => {
    const me = await fetchMe();
    setUser(me);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        signup,
        acceptInvite,
        logout,
        refetchUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/** The signed-in person, or null outside the signed-in app (e.g. a component rendered on its own) */
export function useOptionalAuth() {
  return useContext(AuthContext)?.user ?? null;
}

/**
 * The signed-in person as pages see them in expressions ({{ user.email }}, visibleIf user.role ==
 * "viewer"). Accounts have no separate name, so name is the email. Undefined when nobody is
 * signed in (the page runtime then uses its own placeholder).
 */
export function usePageUser(): { id: string; email: string; name: string; role: string } | undefined {
  const me = useOptionalAuth();
  return React.useMemo(() => (me ? { id: me.id, email: me.email, name: me.email, role: me.role } : undefined), [me?.id, me?.email, me?.role]);
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
