"use client";

import * as React from "react";
import { fetchCurrentUser, logoutSession, type UserProfile } from "@/lib/api";
import { signOutFirebase } from "@/lib/firebase";

const LOGOUT_EVENT_KEY = "study-signed-out-at";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  setUser: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  refreshUser: () => Promise<UserProfile | null>;
  logout: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<UserProfile | null>(null);
  const [loading, setLoading] = React.useState(true);

  const refreshUser = React.useCallback(async () => {
    try {
      const current = await fetchCurrentUser();
      setUser(current);
      return current;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  React.useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void refreshUser();
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === LOGOUT_EVENT_KEY) {
        setUser(null);
        void signOutFirebase();
      }
    };
    const handleFocus = () => {
      void refreshUser();
    };
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", handleFocus);
    };
  }, [refreshUser]);

  const logout = React.useCallback(async () => {
    await logoutSession();
    await signOutFirebase();
    setUser(null);
    try {
      window.localStorage.setItem(LOGOUT_EVENT_KEY, String(Date.now()));
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, setUser, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
