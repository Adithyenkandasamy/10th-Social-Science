"use client";

import * as React from "react";
import { FlyingPointsLayer, type FlyParticle } from "@/components/animations/feedback";
import {
  fetchHomeOverview,
  fetchMe,
  loginWithGoogleToken,
  logoutSession,
  type UserProfile,
} from "@/lib/api";
import { signInWithGooglePopup, signOutFirebase } from "@/lib/firebase";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  points: number;
  streakDays: number;
  refreshUser: () => Promise<UserProfile | null>;
  refreshHomeStats: () => Promise<void>;
  setPointsDirect: (newTotal: number) => void;
  awardPointsAnimation: (delta: number, originEl?: HTMLElement | null) => void;
  signInWithGoogle: () => Promise<UserProfile>;
  signOut: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<UserProfile | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [points, setPoints] = React.useState(0);
  const [streakDays, setStreakDays] = React.useState(0);
  const [particles, setParticles] = React.useState<FlyParticle[]>([]);
  const nextParticleId = React.useRef(1);

  const refreshHomeStats = React.useCallback(async () => {
    try {
      const home = await fetchHomeOverview();
      setPoints(home.points);
      setStreakDays(home.streak_days);
    } catch {
      // Ignore if unauthenticated
    }
  }, []);

  const refreshUser = React.useCallback(async (): Promise<UserProfile | null> => {
    try {
      const me = await fetchMe();
      setUser(me);
      setPoints(me.points ?? 0);
      if (me.onboarding_completed) {
        void refreshHomeStats();
      }
      return me;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [refreshHomeStats]);

  React.useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const setPointsDirect = React.useCallback((newTotal: number) => {
    setPoints(newTotal);
  }, []);

  const awardPointsAnimation = React.useCallback(
    (delta: number, originEl?: HTMLElement | null) => {
      if (delta <= 0 || typeof window === "undefined") return;
      const target = document.getElementById("top-points-counter");
      const targetRect = target?.getBoundingClientRect();
      const endX = targetRect ? targetRect.left + targetRect.width / 2 : window.innerWidth - 100;
      const endY = targetRect ? targetRect.top + targetRect.height / 2 : 32;

      const srcRect = originEl?.getBoundingClientRect();
      const startX = srcRect ? srcRect.left + srcRect.width / 2 : window.innerWidth / 2;
      const startY = srcRect ? srcRect.top + srcRect.height / 2 : window.innerHeight / 2;

      const id = nextParticleId.current++;
      setParticles((prev) => [...prev, { id, amount: delta, startX, startY, endX, endY }]);
      window.setTimeout(() => {
        setParticles((prev) => prev.filter((item) => item.id !== id));
      }, 780);
    },
    [],
  );

  const signInWithGoogle = React.useCallback(async (): Promise<UserProfile> => {
    const idToken = await signInWithGooglePopup();
    const profile = await loginWithGoogleToken(idToken);
    setUser(profile);
    setPoints(profile.points ?? 0);
    if (profile.onboarding_completed) {
      void refreshHomeStats();
    }
    return profile;
  }, [refreshHomeStats]);

  const signOut = React.useCallback(async () => {
    try {
      await logoutSession();
    } catch {}
    await signOutFirebase();
    setUser(null);
    setPoints(0);
    setStreakDays(0);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        points,
        streakDays,
        refreshUser,
        refreshHomeStats,
        setPointsDirect,
        awardPointsAnimation,
        signInWithGoogle,
        signOut,
      }}
    >
      {children}
      <FlyingPointsLayer particles={particles} />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
