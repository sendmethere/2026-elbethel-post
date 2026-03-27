import { Quiz, ParsedChar, RevealedChars } from "./types";

export function makeCellKey(
  verseIdx: number,
  lineIdx: number,
  wordIdx: number,
  charIdx: number
): string {
  return `${verseIdx}_${lineIdx}_${wordIdx}_${charIdx}`;
}

export function makeTitleCellKey(wordIdx: number, charIdx: number): string {
  return `title_${wordIdx}_${charIdx}`;
}

export function parseQuizChars(quiz: Quiz): ParsedChar[] {
  const chars: ParsedChar[] = [];
  quiz.verses.forEach((verse, verseIdx) => {
    verse.lines.forEach((line, lineIdx) => {
      const words = line.split(" ").filter((w) => w.length > 0);
      words.forEach((word, wordIdx) => {
        for (let charIdx = 0; charIdx < word.length; charIdx++) {
          chars.push({
            char: word[charIdx],
            verseIdx,
            lineIdx,
            wordIdx,
            charIdx,
            key: makeCellKey(verseIdx, lineIdx, wordIdx, charIdx),
          });
        }
      });
    });
  });
  return chars;
}

// Given an input string, return all cell keys that should be revealed.
// Spaces in the input are ignored so multi-word inputs like "내주의보혈은"
// match "내 주의 보혈은" across word boundaries.
export function findRevealPositions(quiz: Quiz, input: string): string[] {
  if (!input.trim()) return [];

  // Normalize: remove all whitespace from the query
  const query = input.replace(/\s/g, "");
  if (!query) return [];

  const toReveal: string[] = [];
  const seen = new Set<string>();

  // ── 제목 검색 ──
  const titleWords = quiz.title.split(" ").filter((w) => w.length > 0);
  const titleCharMap: Array<{ wordIdx: number; charIdx: number }> = [];
  titleWords.forEach((word, wordIdx) => {
    for (let charIdx = 0; charIdx < word.length; charIdx++) {
      titleCharMap.push({ wordIdx, charIdx });
    }
  });
  const collapsedTitle = titleCharMap
    .map(({ wordIdx, charIdx }) => titleWords[wordIdx][charIdx])
    .join("");
  let titleSearchPos = 0;
  while (true) {
    const idx = collapsedTitle.indexOf(query, titleSearchPos);
    if (idx === -1) break;
    for (let i = idx; i < idx + query.length; i++) {
      const { wordIdx, charIdx } = titleCharMap[i];
      const key = makeTitleCellKey(wordIdx, charIdx);
      if (!seen.has(key)) {
        seen.add(key);
        toReveal.push(key);
      }
    }
    titleSearchPos = idx + 1;
  }

  quiz.verses.forEach((verse, verseIdx) => {
    verse.lines.forEach((line, lineIdx) => {
      const words = line.split(" ").filter((w) => w.length > 0);

      // Build flat char map: collapsed position → { wordIdx, charIdx }
      const charMap: Array<{ wordIdx: number; charIdx: number }> = [];
      words.forEach((word, wordIdx) => {
        for (let charIdx = 0; charIdx < word.length; charIdx++) {
          charMap.push({ wordIdx, charIdx });
        }
      });

      // Collapsed line with spaces removed
      const collapsed = charMap.map(({ wordIdx, charIdx }) => words[wordIdx][charIdx]).join("");

      // Search for all occurrences of query in collapsed line
      let searchPos = 0;
      while (true) {
        const idx = collapsed.indexOf(query, searchPos);
        if (idx === -1) break;
        for (let i = idx; i < idx + query.length; i++) {
          const { wordIdx, charIdx } = charMap[i];
          const key = makeCellKey(verseIdx, lineIdx, wordIdx, charIdx);
          if (!seen.has(key)) {
            seen.add(key);
            toReveal.push(key);
          }
        }
        searchPos = idx + 1;
      }
    });
  });

  return toReveal;
}

export function isAllRevealed(quiz: Quiz, revealed: RevealedChars): boolean {
  const allChars = parseQuizChars(quiz);
  return allChars.length > 0 && allChars.every((c) => revealed[c.key] === true);
}

export function getTotalCharCount(quiz: Quiz): number {
  return parseQuizChars(quiz).length;
}

export function getRevealedCharCount(quiz: Quiz, revealed: RevealedChars): number {
  return parseQuizChars(quiz).filter((c) => revealed[c.key] === true).length;
}

export function getTitleCharCount(quiz: Quiz): number {
  return quiz.title
    .split(" ")
    .filter((w) => w.length > 0)
    .reduce((sum, w) => sum + w.length, 0);
}

export function getTitleRevealedCount(quiz: Quiz, revealed: RevealedChars): number {
  let count = 0;
  quiz.title.split(" ").filter((w) => w.length > 0).forEach((word, wordIdx) => {
    for (let charIdx = 0; charIdx < word.length; charIdx++) {
      if (revealed[makeTitleCellKey(wordIdx, charIdx)]) count++;
    }
  });
  return count;
}

export function getRandomUnrevealedKey(quiz: Quiz, revealed: RevealedChars): string | null {
  const hidden = parseQuizChars(quiz).filter((c) => !revealed[c.key]);
  if (hidden.length === 0) return null;
  const pick = hidden[Math.floor(Math.random() * hidden.length)];
  return pick.key;
}

// ── 한국어 초성(자음) 추출 ──
const CHOSEONG = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];

export function getChoseong(char: string): string | null {
  const code = char.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return null; // 한글 음절이 아닌 경우
  const idx = Math.floor((code - 0xac00) / (21 * 28));
  return CHOSEONG[idx];
}

// 특정 줄의 모든 셀에 대해 { cellKey: 초성 } 맵 반환
export function getLineConsonantMap(
  quiz: Quiz,
  verseIdx: number,
  lineIdx: number
): Record<string, string> {
  const result: Record<string, string> = {};
  const verse = quiz.verses[verseIdx];
  if (!verse) return result;
  const line = verse.lines[lineIdx];
  if (!line) return result;
  const words = line.split(" ").filter((w) => w.length > 0);
  words.forEach((word, wordIdx) => {
    for (let charIdx = 0; charIdx < word.length; charIdx++) {
      const consonant = getChoseong(word[charIdx]);
      if (consonant) {
        result[makeCellKey(verseIdx, lineIdx, wordIdx, charIdx)] = consonant;
      }
    }
  });
  return result;
}

export function getActualRemaining(
  remainingSeconds: number,
  running: boolean,
  startedAt: number | null
): number {
  if (!running || startedAt === null) return remainingSeconds;
  const elapsed = (Date.now() - startedAt) / 1000;
  return Math.max(0, remainingSeconds - elapsed);
}

export function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
