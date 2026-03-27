"use client";
import { useEffect, useState } from "react";
import { TimerState } from "@/lib/types";
import { getActualRemaining, formatTime } from "@/lib/gameUtils";

interface TimerProps {
  timer: TimerState;
  onExpire?: () => void;
  className?: string;
}

export default function Timer({ timer, onExpire, className }: TimerProps) {
  const [display, setDisplay] = useState(
    formatTime(getActualRemaining(timer.remainingSeconds, timer.running, timer.startedAt))
  );

  useEffect(() => {
    const tick = () => {
      const rem = getActualRemaining(timer.remainingSeconds, timer.running, timer.startedAt);
      setDisplay(formatTime(rem));
      if (rem <= 0 && timer.running) {
        onExpire?.();
      }
    };
    tick();
    if (!timer.running) return;
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [timer, onExpire]);

  const rem = getActualRemaining(timer.remainingSeconds, timer.running, timer.startedAt);
  const urgent = rem <= 60 && timer.running;

  return (
    <div
      className={[
        "font-mono text-3xl font-bold tabular-nums px-4 py-2 rounded-xl border-2",
        urgent
          ? "text-red-600 border-red-400 bg-red-50 animate-pulse"
          : "text-amber-700 border-amber-400 bg-amber-50",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {display}
    </div>
  );
}
