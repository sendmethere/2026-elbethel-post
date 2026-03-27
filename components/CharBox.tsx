"use client";
import { useEffect, useState } from "react";

interface CharBoxProps {
  char: string;
  revealed: boolean;
  onClick?: () => void;
  clickable?: boolean;
  hint?: string;
  large?: boolean;
}

export default function CharBox({ char, revealed, onClick, clickable, hint, large }: CharBoxProps) {
  const [animating, setAnimating] = useState(false);
  const [wasRevealed, setWasRevealed] = useState(revealed);

  useEffect(() => {
    if (revealed && !wasRevealed) {
      setAnimating(true);
      const t = setTimeout(() => setAnimating(false), 400);
      setWasRevealed(true);
      return () => clearTimeout(t);
    }
    if (!revealed) setWasRevealed(false);
  }, [revealed, wasRevealed]);

  return (
    <span
      onClick={clickable ? onClick : undefined}
      className={[
        large
          ? "inline-flex items-center justify-center min-w-[2rem] h-9 mx-[1px] rounded text-base font-medium border transition-all duration-300"
          : "inline-flex items-center justify-center min-w-[1.6rem] h-7 mx-[1px] rounded text-sm font-medium border transition-all duration-300",
        revealed
          ? `bg-amber-50 border-amber-400 text-gray-800 ${animating ? "scale-110" : "scale-100"}`
          : "bg-amber-200 border-amber-400 text-amber-200 select-none",
        clickable && !revealed ? "cursor-pointer hover:bg-amber-300 hover:scale-105" : "",
        clickable && revealed ? "cursor-default" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {revealed ? char : hint ? <span className="text-amber-500 text-xs font-bold">{hint}</span> : "\u00A0"}
    </span>
  );
}
