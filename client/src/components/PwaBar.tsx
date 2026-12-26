"use client";

import { useEffect, useState } from "react";
import { flushAttemptQueue, getQueuedAttempts } from "@/lib/syncQueue";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function PwaBar() {
  const [online, setOnline] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setOnline(navigator.onLine);
    setQueuedCount(getQueuedAttempts().length);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    async function handleOnline() {
      setOnline(true);
      await flushAttemptQueue();
      setQueuedCount(getQueuedAttempts().length);
    }

    function handleOffline() {
      setOnline(false);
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

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="inline-flex items-center gap-2 rounded-full border border-[#e5e7eb] bg-white px-3 py-1 font-medium text-[#374151]">
        <span
          className={`h-2 w-2 rounded-full ${online ? "bg-[#15803d]" : "bg-[#b45309]"}`}
          aria-hidden="true"
        />
        <span>{online ? "Online" : "Offline mode (saved locally)"}</span>
        {queuedCount > 0 && (
          <span className="text-[#b45309]">· {queuedCount} pending sync</span>
        )}
      </div>

      {installEvent && (
        <button
          type="button"
          onClick={handleInstallClick}
          className="min-h-[32px] rounded-lg border border-[#bfdbfe] bg-[#eff6ff] px-3 font-semibold text-[#1d4ed8] hover:bg-[#dbeafe]"
        >
          Install app
        </button>
      )}
    </div>
  );
}
