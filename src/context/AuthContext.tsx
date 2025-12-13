import { createContext, useContext, useEffect, useMemo, useState, ReactNode, ReactElement } from 'react';
import type { LoginResponse } from '../utils/type';
import { currentSession } from '../api/tauriClient';

interface AuthContextValue {
  session: LoginResponse | null;
  setSession: (session: LoginResponse | null) => void;
  initializing: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }): ReactElement {
  const [session, setSession] = useState<LoginResponse | null>(null);
  const [initializing, setInitializing] = useState<boolean>(true);

  useEffect(() => {
    let mounted = true;
    currentSession()
      .then(activeSession => {
        if (mounted) {
          setSession(activeSession);
        }
      })
      .catch(() => {
        if (mounted) {
          setSession(null);
        }
      })
      .finally(() => {
        if (mounted) {
          setInitializing(false);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ session, setSession, initializing }),
    [session, initializing],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
