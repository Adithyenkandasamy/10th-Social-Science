"use client";

import * as React from "react";
import { Square, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isSpeechSupported, stopSpeech, subscribeSpeech, toggleSpeech } from "@/lib/speech";
import { cn } from "@/lib/utils";

interface SpeakButtonProps {
  speechId: string;
  text: string;
  label?: string;
  compact?: boolean;
  className?: string;
}

export function SpeakButton({
  speechId,
  text,
  label = "Listen",
  compact = false,
  className,
}: SpeakButtonProps) {
  const [supported, setSupported] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const playingRef = React.useRef(false);
  playingRef.current = playing;

  React.useEffect(() => {
    setSupported(isSpeechSupported());
    return subscribeSpeech((activeId) => {
      setPlaying(activeId === speechId);
    });
  }, [speechId]);

  React.useEffect(() => {
    return () => {
      if (playingRef.current) {
        stopSpeech();
      }
    };
  }, []);

  if (!supported || !text.trim()) return null;

  return (
    <Button
      type="button"
      variant={playing ? "default" : "ghost"}
      size="sm"
      aria-pressed={playing}
      aria-label={playing ? `Stop reading ${label}` : `Listen to ${label}`}
      onClick={(e) => {
        e.stopPropagation();
        toggleSpeech(speechId, text);
      }}
      className={cn(
        compact ? "h-8 min-w-8 rounded-lg px-2 text-xs" : "h-9 gap-1.5 rounded-xl px-2.5 text-xs",
        playing ? "" : "text-muted-foreground hover:text-foreground",
        className,
      )}
    >
      {playing ? (
        <>
          <Square className="h-3.5 w-3.5 fill-current" />
          <span>Stop</span>
        </>
      ) : (
        <>
          <Volume2 className="h-4 w-4" />
          {!compact && <span>{label}</span>}
        </>
      )}
    </Button>
  );
}
