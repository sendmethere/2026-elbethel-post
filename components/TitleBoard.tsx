"use client";
import { Quiz, RevealedChars } from "@/lib/types";
import { makeTitleCellKey } from "@/lib/gameUtils";
import CharBox from "./CharBox";

interface TitleBoardProps {
  quiz: Quiz;
  revealed: RevealedChars;
  largeChars?: boolean;
}

export default function TitleBoard({ quiz, revealed, largeChars }: TitleBoardProps) {
  const words = quiz.title.split(" ").filter((w) => w.length > 0);

  return (
    <div className="p-3 mb-2 bg-white rounded-xl border-2 border-amber-400 shadow-sm">
      <div className="text-[10px] text-center font-semibold text-amber-500 uppercase tracking-wide mb-2">
        제목
      </div>
      <div className="flex flex-wrap gap-x-2 gap-y-1 items-center justify-center">
        {words.map((word, wordIdx) => (
          <span key={wordIdx} className="inline-flex">
            {word.split("").map((char, charIdx) => {
              const key = makeTitleCellKey(wordIdx, charIdx);
              return (
                <CharBox
                  key={key}
                  char={char}
                  revealed={!!revealed[key]}
                  large={largeChars}
                />
              );
            })}
          </span>
        ))}
      </div>
    </div>
  );
}
