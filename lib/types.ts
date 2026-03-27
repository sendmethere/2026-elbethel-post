export type Phase = "준비" | "1단계" | "2단계" | "3단계" | "종료";

export interface TimerState {
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
  startedAt: number | null; // ms timestamp
}

export interface GameState {
  phase: Phase;
  currentQuizId: string | null;
  timer: TimerState;
  locked: boolean;
}

export interface Verse {
  label: string; // "1절", "2절", "후렴" etc.
  lines: string[];
}

export interface Quiz {
  id: string;
  title: string;
  verses: Verse[];
}

export interface Group {
  name: string;
  currency: number;
}

export interface Player {
  id: string;
  name: string;
  groupId: string;
  attemptsLeft: number; // 개인돋보기 횟수 (기본 10회, 추가 구매 가능)
}

export type InputResult = "hit" | "miss" | "duplicate";

export interface InputRecord {
  input: string;
  result: InputResult;
  revealedCount: number;
  timestamp: number;
}

export interface ChallengeRecord {
  input: string;
  groupId: string;
  result: InputResult;
  timestamp: number;
}

// cellKey format: "{verseIdx}_{lineIdx}_{wordIdx}_{charIdx}"
export type RevealedChars = Record<string, boolean>;

export interface ParsedChar {
  char: string;
  verseIdx: number;
  lineIdx: number;
  wordIdx: number;
  charIdx: number;
  key: string;
}
