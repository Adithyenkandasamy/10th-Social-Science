"use client";

import { useEffect, useState } from "react";
import { checkBackendHealth } from "@/lib/api";
import { flushAttemptQueue, getQueuedAttempts } from "@/lib/syncQueue";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function PwaBar() {
  const [online, setOnline] = useState(true);
  const [backendReachable, setBackendReachable] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setOnline(navigator.onLine);
    setQueuedCount(getQueuedAttempts().length);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    async function refreshConnectivity() {
      const isOnline = navigator.onLine;
      setOnline(isOnline);
      if (isOnline) {
        const ok = await checkBackendHealth(true);
        setBackendReachable(ok);
        if (ok) {
          await flushAttemptQueue();
          setQueuedCount(getQueuedAttempts().length);
        }
      } else {
        setBackendReachable(false);
      }
    }

    void refreshConnectivity();

    function handleOnline() {
      void refreshConnectivity();
    }

    function handleOffline() {
      setOnline(false);
      setBackendReachable(false);
    }

    function handleInstallPrompt(e: Event) {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    }

    function handleQueueUpdated() {
      setQueuedCount(getQueuedAttempts().length);
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("tn10:queue-updated", handleQueueUpdated);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("tn10:queue-updated", handleQueueUpdated);
    };
  }, []);

  async function handleInstallClick() {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  }

  const isConnected = online && backendReachable;

  return (
    <div className="space-y-2 text-xs text-[#4b5563]">
      <div className="flex items-center gap-2 px-1">
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${isConnected ? "bg-[#15803d]" : "bg-[#b45309]"}`}
          aria-hidden="true"
        />
        <span>{isConnected ? "Synced · Online" : "Offline · Saved locally"}</span>
      </div>

      {queuedCount > 0 && (
        <p className="px-1 font-medium text-[#b45309]">{queuedCount} pending sync</p>
      )}

      {installEvent && (
        <button
          type="button"
          onClick={handleInstallClick}
          className="w-full rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] px-3 py-1.5 text-left font-semibold text-[#1d4ed8] hover:bg-[#eef2ff]"
        >
          Install app
        </button>
      )}
    </div>
  );
}
