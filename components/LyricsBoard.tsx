"use client";
import { Quiz, RevealedChars } from "@/lib/types";
import CharBox from "./CharBox";
import { makeCellKey } from "@/lib/gameUtils";

interface LyricsBoardProps {
  quiz: Quiz;
  revealed: RevealedChars;
  onCharClick?: (key: string) => void; // for admin reveal-specific feature
  consonantHints?: Record<string, string>; // cellKey → consonant char
  twoColumns?: boolean;
  largeChars?: boolean;
}

export default function LyricsBoard({ quiz, revealed, onCharClick, consonantHints, twoColumns, largeChars }: LyricsBoardProps) {
  return (
    <div className={twoColumns ? "grid grid-cols-2 gap-3" : "space-y-5"}>
      {quiz.verses.map((verse, verseIdx) => (
        <div key={verseIdx} className="p-3 bg-white rounded-xl border border-amber-200 shadow-sm">
          <div className="text-xs font-semibold text-amber-600 mb-2 uppercase tracking-wide">
            {verse.label}
          </div>
          <div className="space-y-2">
            {verse.lines.map((line, lineIdx) => {
              const words = line.split(" ").filter((w) => w.length > 0);
              return (
                <div key={lineIdx} className="flex flex-wrap gap-x-2 gap-y-1 items-center">
                  {words.map((word, wordIdx) => (
                    <span key={wordIdx} className="inline-flex">
                      {word.split("").map((char, charIdx) => {
                        const key = makeCellKey(verseIdx, lineIdx, wordIdx, charIdx);
                        return (
                          <CharBox
                            key={key}
                            char={char}
                            revealed={!!revealed[key]}
                            clickable={!!onCharClick}
                            onClick={() => onCharClick?.(key)}
                            hint={consonantHints?.[key]}
                            large={largeChars}
                          />
                        );
                      })}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
