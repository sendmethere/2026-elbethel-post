"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { ref, onValue, update, off, push, runTransaction, remove } from "firebase/database";
import { signOut } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { GameState, Quiz, RevealedChars, Group, ChallengeRecord, Phase } from "@/lib/types";
import { INITIAL_QUIZZES, INITIAL_GAME_STATE, INITIAL_GROUPS } from "@/lib/quizData";
import {
  findRevealPositions,
  getActualRemaining,
  getRandomUnrevealedKey,
  getLineConsonantMap,
  getTotalCharCount,
  getRevealedCharCount,
  getTitleCharCount,
  getTitleRevealedCount,
} from "@/lib/gameUtils";
import LyricsBoard from "@/components/LyricsBoard";
import TitleBoard from "@/components/TitleBoard";
import Timer from "@/components/Timer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";

const PHASES: Phase[] = ["준비", "1단계", "2단계", "3단계", "종료"];
const PHASE_COLORS: Record<string, string> = {
  준비: "bg-gray-200 text-gray-700",
  "1단계": "bg-green-200 text-green-800",
  "2단계": "bg-blue-200 text-blue-800",
  "3단계": "bg-red-200 text-red-800",
  종료: "bg-gray-300 text-gray-600",
};
const GROUPS = [
  { id: "group1", label: "1조" },
  { id: "group2", label: "2조" },
  { id: "group3", label: "3조" },
];

export default function AdminGamePage() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [revealed, setRevealed] = useState<RevealedChars>({});
  const [groups, setGroups] = useState<Record<string, Group>>({});
  const [players, setPlayers] = useState<Record<string, { attemptsLeft: number }>>({});
  const [challengeHistory, setChallengeHistory] = useState<ChallengeRecord[]>([]);
  const [challengeInput, setChallengeInput] = useState("");
  // 선택된 조 (도전 모드 + 아이템 + 화폐 표시)
  const [activeGroup, setActiveGroup] = useState("group1");
  const [timerInput, setTimerInput] = useState(10);
  const [consonantHints, setConsonantHints] = useState<Record<string, string>>({});
  const [revealDialogOpen, setRevealDialogOpen] = useState(false);
  const [consonantDialogOpen, setConsonantDialogOpen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [endDialogOpen, setEndDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const timerExpiredRef = useRef(false);

  useEffect(() => {
    const r = ref(db, "gameState");
    const unsub = onValue(r, (snap) => {
      if (snap.exists()) setGameState(snap.val());
    });
    return () => off(r, "value", unsub);
  }, []);

  useEffect(() => {
    const r = ref(db, "quizzes");
    const unsub = onValue(r, (snap) => {
      if (snap.exists()) {
        const data = snap.val() as Record<string, Quiz>;
        // quiz1, quiz2... 순서 정렬
        const sorted = Object.values(data).sort((a, b) => a.id.localeCompare(b.id));
        setQuizzes(sorted);
      }
    });
    return () => off(r, "value", unsub);
  }, []);

  useEffect(() => {
    if (!gameState?.currentQuizId) {
      setQuiz(null);
      setRevealed({});
      setConsonantHints({});
      return;
    }
    const qid = gameState.currentQuizId;
    const qRef = ref(db, `quizzes/${qid}`);
    const rRef = ref(db, `revealedChars/${qid}`);
    const cRef = ref(db, `consonantHints/${qid}`);
    const quizUnsub = onValue(qRef, (snap) => {
      if (snap.exists()) setQuiz(snap.val());
    });
    const revUnsub = onValue(rRef, (snap) => {
      setRevealed(snap.exists() ? snap.val() : {});
    });
    const conUnsub = onValue(cRef, (snap) => {
      setConsonantHints(snap.exists() ? snap.val() : {});
    });
    return () => {
      off(qRef, "value", quizUnsub);
      off(rRef, "value", revUnsub);
      off(cRef, "value", conUnsub);
    };
  }, [gameState?.currentQuizId]);

  useEffect(() => {
    const r = ref(db, "groups");
    const unsub = onValue(r, (snap) => {
      if (snap.exists()) setGroups(snap.val());
    });
    return () => off(r, "value", unsub);
  }, []);

  useEffect(() => {
    const r = ref(db, "players");
    const unsub = onValue(r, (snap) => {
      setPlayers(snap.exists() ? snap.val() : {});
    });
    return () => off(r, "value", unsub);
  }, []);

  useEffect(() => {
    const r = ref(db, "challengeHistory");
    const unsub = onValue(r, (snap) => {
      if (snap.exists()) {
        const data = snap.val() as Record<string, ChallengeRecord>;
        setChallengeHistory(
          Object.values(data).sort((a, b) => b.timestamp - a.timestamp).slice(0, 30)
        );
      } else {
        setChallengeHistory([]);
      }
    });
    return () => off(r, "value", unsub);
  }, []);

  // ── 초기 데이터 설정 ──
  const seedData = async () => {
    try {
      const updates: Record<string, unknown> = {};
      updates["gameState"] = INITIAL_GAME_STATE;
      Object.entries(INITIAL_GROUPS).forEach(([id, g]) => {
        updates[`groups/${id}`] = g;
      });
      INITIAL_QUIZZES.forEach((q) => {
        updates[`quizzes/${q.id}`] = q;
      });
      await update(ref(db), updates);
      toast.success("초기 데이터 설정 완료!");
    } catch (e) {
      console.error(e);
      toast.error("초기화 오류");
    }
  };

  // ── 전체 초기화 ──
  const resetAll = async () => {
    try {
      const updates: Record<string, unknown> = {};
      // 게임 상태 초기화
      updates["gameState"] = INITIAL_GAME_STATE;
      // 화폐 초기화
      Object.entries(INITIAL_GROUPS).forEach(([id, g]) => {
        updates[`groups/${id}`] = g;
      });
      await update(ref(db), updates);
      // 공개된 글자 전체 삭제 (조별 + 개인 + 자음 힌트)
      await remove(ref(db, "revealedChars"));
      await remove(ref(db, "personalRevealedChars"));
      await remove(ref(db, "consonantHints"));
      // 플레이어 기회 초기화 (삭제 대신 attemptsLeft 리셋)
      const playerUpdates: Record<string, number> = {};
      Object.keys(players).forEach((pid) => {
        playerUpdates[`players/${pid}/attemptsLeft`] = 10;
      });
      if (Object.keys(playerUpdates).length > 0) await update(ref(db), playerUpdates);
      await remove(ref(db, "inputHistory"));
      await remove(ref(db, "challengeHistory"));
      setResetDialogOpen(false);
      toast.success("전체 초기화 완료!");
    } catch (e) {
      console.error(e);
      toast.error("초기화 오류");
    }
  };

  // ── 가사 초기화 (현재 퀴즈) + 돋보기 리셋 ──
  const resetRevealedChars = async () => {
    if (!gameState?.currentQuizId) return;
    const qid = gameState.currentQuizId;
    const playerUpdates: Record<string, number> = {};
    Object.keys(players).forEach((pid) => {
      playerUpdates[`players/${pid}/attemptsLeft`] = 10;
    });
    await Promise.all([
      remove(ref(db, `revealedChars/${qid}`)),
      remove(ref(db, `personalRevealedChars/${qid}`)),
      remove(ref(db, `consonantHints/${qid}`)),
      ...(Object.keys(playerUpdates).length > 0 ? [update(ref(db), playerUpdates)] : []),
    ]);
    toast.success("가사 공개 및 돋보기 초기화 완료!");
  };

  const setPhase = async (phase: Phase) => {
    await update(ref(db, "gameState"), { phase });
    toast.success(`${phase}으로 전환`);
  };

  const selectQuiz = async (quizId: string) => {
    await update(ref(db, "gameState"), { currentQuizId: quizId });
  };

  const toggleLock = async () => {
    if (!gameState) return;
    await update(ref(db, "gameState"), { locked: !gameState.locked });
    toast.info(gameState.locked ? "잠금 해제" : "잠금 설정");
  };

  const startTimer = async () => {
    if (!gameState) return;
    await update(ref(db, "gameState/timer"), { running: true, startedAt: Date.now() });
    timerExpiredRef.current = false;
  };

  const pauseTimer = async () => {
    if (!gameState) return;
    const rem = getActualRemaining(
      gameState.timer.remainingSeconds,
      gameState.timer.running,
      gameState.timer.startedAt
    );
    await update(ref(db, "gameState/timer"), {
      running: false,
      remainingSeconds: Math.max(0, rem),
      startedAt: null,
    });
  };

  const adjustTimer = async (deltaSec: number) => {
    if (!gameState) return;
    const cur = getActualRemaining(
      gameState.timer.remainingSeconds,
      gameState.timer.running,
      gameState.timer.startedAt
    );
    const newRem = Math.max(0, cur + deltaSec);
    if (gameState.timer.running) {
      await update(ref(db, "gameState/timer"), { remainingSeconds: newRem, startedAt: Date.now() });
    } else {
      await update(ref(db, "gameState/timer"), { remainingSeconds: newRem, totalSeconds: newRem });
    }
  };

  const setTimerMinutes = async () => {
    const secs = timerInput * 60;
    await update(ref(db, "gameState/timer"), {
      totalSeconds: secs,
      remainingSeconds: secs,
      running: false,
      startedAt: null,
    });
    toast.success(`타이머 ${timerInput}분으로 설정`);
  };

  const handleTimerExpire = useCallback(async () => {
    if (timerExpiredRef.current) return;
    timerExpiredRef.current = true;
    await update(ref(db, "gameState/timer"), { running: false, remainingSeconds: 0 });
    toast.warning("타이머 종료!");
  }, []);

  const submitChallenge = async () => {
    if (submittingRef.current) return;
    if (!challengeInput.trim() || !quiz || !gameState) return;
    submittingRef.current = true;
    setSubmitting(true);
    const trimmed = challengeInput.trim();
    try {
      const positions = findRevealPositions(quiz, trimmed);
      const newPositions = positions.filter((k) => !revealed[k]);
      const result = newPositions.length > 0 ? "hit" : "miss";
      if (result === "hit") {
        const updates: Record<string, boolean> = {};
        newPositions.forEach((k) => {
          updates[`revealedChars/${gameState.currentQuizId}/${k}`] = true;
        });
        await update(ref(db), updates);
      }
      await runTransaction(ref(db, `groups/${activeGroup}/currency`), (cur) =>
        Math.max(0, (cur ?? 0) - 10)
      );
      await push(ref(db, "challengeHistory"), {
        input: trimmed,
        groupId: activeGroup,
        result,
        timestamp: Date.now(),
      });
      if (result === "hit") toast.success(`${newPositions.length}자 공개! (-10원)`);
      else toast.error("없는 글자 (-10원)");
      setChallengeInput("");
    } catch (e) {
      console.error(e);
      toast.error("오류 발생");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const revealRandom = async () => {
    if (!quiz || !gameState) return;
    if ((groups[activeGroup]?.currency ?? 0) < 100) {
      toast.error("화폐 부족 (100원 필요)");
      return;
    }
    const key = getRandomUnrevealedKey(quiz, revealed);
    if (!key) { toast.info("공개할 글자가 없습니다."); return; }
    await Promise.all([
      update(ref(db), { [`revealedChars/${gameState.currentQuizId}/${key}`]: true }),
      runTransaction(ref(db, `groups/${activeGroup}/currency`), (cur) =>
        Math.max(0, (cur ?? 0) - 100)
      ),
    ]);
    toast.success("랜덤 글자 공개! (-100원)");
  };

  const revealLineConsonants = async (verseIdx: number, lineIdx: number) => {
    if (!quiz || !gameState?.currentQuizId) return;
    if ((groups[activeGroup]?.currency ?? 0) < 300) {
      toast.error("화폐 부족 (300원 필요)");
      return;
    }
    const consonantMap = getLineConsonantMap(quiz, verseIdx, lineIdx);
    if (Object.keys(consonantMap).length === 0) {
      toast.info("공개할 자음이 없습니다.");
      return;
    }
    const updates: Record<string, string> = {};
    Object.entries(consonantMap).forEach(([key, consonant]) => {
      updates[`consonantHints/${gameState.currentQuizId}/${key}`] = consonant;
    });
    await Promise.all([
      update(ref(db), updates),
      runTransaction(ref(db, `groups/${activeGroup}/currency`), (cur) =>
        Math.max(0, (cur ?? 0) - 300)
      ),
    ]);
    setConsonantDialogOpen(false);
    toast.success(`${quiz.verses[verseIdx].label} ${lineIdx + 1}번째 줄 자음 공개! (-300원)`);
  };

  const handleRevealChar = async (key: string) => {
    if (!gameState?.currentQuizId) return;
    await update(ref(db), { [`revealedChars/${gameState.currentQuizId}/${key}`]: true });
    await runTransaction(ref(db, `groups/${activeGroup}/currency`), (cur) =>
      Math.max(0, (cur ?? 0) - 200)
    );
    setRevealDialogOpen(false);
    toast.success("선택 글자 공개! (-200원)");
  };

  const activeGroupLabel = GROUPS.find((g) => g.id === activeGroup)?.label ?? "";
  const activeGroupCurrency = groups[activeGroup]?.currency ?? 0;
  // 선택된 조의 challenge history만 필터
  const filteredHistory = challengeHistory.filter((h) => h.groupId === activeGroup);

  // 게임 종료 결과 계산
  const endLyricsTotal = quiz ? getTotalCharCount(quiz) : 0;
  const endTitleTotal = quiz ? getTitleCharCount(quiz) : 0;
  const endTotal = endLyricsTotal + endTitleTotal;
  const endRevealed = quiz
    ? getRevealedCharCount(quiz, revealed) + getTitleRevealedCount(quiz, revealed)
    : 0;
  const endPct = endTotal > 0 ? Math.round((endRevealed / endTotal) * 100) : 0;
  const INITIAL_CURRENCY = 10000;

  return (
    <div className="h-screen flex flex-col bg-gray-50 overflow-hidden">
      {/* ── 상단 헤더 (컴팩트) ── */}
      <header className="flex items-center justify-between px-3 py-2 bg-white border-b shadow-sm shrink-0 flex-wrap gap-1">
        <div className="flex items-center gap-2">
          <span className="font-bold text-gray-800 text-sm">진행자 패널</span>
          <span className={`px-2 py-0.5 rounded text-xs font-semibold ${PHASE_COLORS[gameState?.phase ?? "준비"]}`}>
            {gameState?.phase ?? "로딩..."}
          </span>
          {gameState?.locked && (
            <span className="text-xs bg-red-100 text-red-700 px-1.5 py-0.5 rounded font-semibold">🔒</span>
          )}
          {quiz && (
            <span className="text-xs text-amber-600 font-medium">
              {quizzes.findIndex((q) => q.id === gameState?.currentQuizId) + 1}번
            </span>
          )}
          {gameState?.timer && (
            <Timer timer={gameState.timer} onExpire={handleTimerExpire} className="text-base px-2 py-0.5 rounded text-xs border" />
          )}
        </div>
        <div className="flex gap-1 flex-wrap">
          <Button size="sm" variant="outline" className="h-7 text-xs px-2" onClick={seedData}>초기 데이터</Button>
          <Button size="sm" variant="destructive" className="h-7 text-xs px-2" onClick={() => setResetDialogOpen(true)}>전체 초기화</Button>
          <Link href="/admin/manage"><Button variant="outline" size="sm" className="h-7 text-xs px-2">관리 도구</Button></Link>
          <Button variant="ghost" size="sm" className="h-7 text-xs px-2" onClick={() => signOut(auth)}>로그아웃</Button>
        </div>
      </header>

      {/* ── 본문: 사이드바 + 가사 보드 ── */}
      <div className="flex flex-1 overflow-hidden">

        {/* ── 왼쪽 사이드바 (컴팩트 컨트롤) ── */}
        <aside className="w-56 shrink-0 bg-white border-r overflow-y-auto p-2 space-y-3 pb-4">

          {/* 페이즈 */}
          <div>
            <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-1">페이즈</p>
            <div className="grid grid-cols-3 gap-1">
              {PHASES.map((p) => (
                <Button
                  key={p}
                  size="sm"
                  variant={gameState?.phase === p ? "default" : "outline"}
                  onClick={() => p === "종료" ? setEndDialogOpen(true) : setPhase(p)}
                  className={[
                    "h-7 text-xs px-1",
                    gameState?.phase === p ? "bg-amber-600 text-white border-amber-600" : "",
                  ].join(" ")}
                >
                  {p}
                </Button>
              ))}
            </div>
            <Button
              size="sm"
              variant={gameState?.locked ? "destructive" : "outline"}
              onClick={toggleLock}
              className="w-full h-7 text-xs mt-1"
            >
              {gameState?.locked ? "🔒 잠금해제" : "🔓 잠금"}
            </Button>
          </div>

          <Separator />

          {/* 퀴즈 선택 */}
          <div>
            <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-1">퀴즈</p>
            <div className="flex flex-wrap gap-1">
              {quizzes.map((q, idx) => (
                <Button
                  key={q.id}
                  size="sm"
                  variant={gameState?.currentQuizId === q.id ? "default" : "outline"}
                  onClick={() => selectQuiz(q.id)}
                  className={[
                    "w-8 h-8 text-sm font-bold p-0",
                    gameState?.currentQuizId === q.id ? "bg-amber-600 text-white border-amber-600" : "border-gray-300",
                  ].join(" ")}
                >
                  {idx + 1}
                </Button>
              ))}
              {quiz && (
                <Button size="sm" variant="outline"
                  className="h-8 text-[10px] border-red-300 text-red-600 hover:bg-red-50 px-1"
                  onClick={resetRevealedChars}>
                  가사초기화
                </Button>
              )}
            </div>
          </div>

          <Separator />

          {/* 타이머 */}
          <div>
            <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-1">타이머</p>
            {gameState?.timer && (
              <div className="space-y-1">
                <div className="grid grid-cols-2 gap-1">
                  <Button size="sm" onClick={startTimer} disabled={gameState.timer.running}
                    className="h-7 text-xs bg-green-600 hover:bg-green-700 text-white">▶ 시작</Button>
                  <Button size="sm" onClick={pauseTimer} disabled={!gameState.timer.running}
                    variant="outline" className="h-7 text-xs">⏸ 정지</Button>
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => adjustTimer(60)}>+1분</Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => adjustTimer(-60)}>-1분</Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => adjustTimer(30)}>+30초</Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => adjustTimer(-30)}>-30초</Button>
                </div>
                <div className="flex items-center gap-1">
                  <Input type="number" value={timerInput}
                    onChange={(e) => setTimerInput(Number(e.target.value))}
                    className="w-16 text-center border-amber-200 h-7 text-xs" min={1} />
                  <span className="text-xs text-gray-500">분</span>
                  <Button size="sm" onClick={setTimerMinutes} variant="outline" className="h-7 text-xs flex-1">설정</Button>
                </div>
              </div>
            )}
          </div>

          <Separator />

          {/* 조 선택 + 화폐 */}
          <div>
            <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-1">조 / 화폐</p>
            <div className="flex gap-1 mb-2">
              {GROUPS.map((g) => (
                <Button
                  key={g.id}
                  size="sm"
                  variant={activeGroup === g.id ? "default" : "outline"}
                  onClick={() => setActiveGroup(g.id)}
                  className={[
                    "flex-1 h-7 text-xs font-bold",
                    activeGroup === g.id ? "bg-amber-600 text-white border-amber-600" : "",
                  ].join(" ")}
                >
                  {g.label}
                </Button>
              ))}
            </div>
            {/* 화폐 크게 표시 */}
            <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-center">
              <p className="text-[10px] text-amber-500 font-medium mb-0.5">{activeGroupLabel} 보유 화폐</p>
              <p className="text-2xl font-extrabold text-amber-700 tabular-nums leading-tight">
                {activeGroupCurrency.toLocaleString()}
                <span className="text-base font-semibold ml-0.5">원</span>
              </p>
            </div>
          </div>

          <Separator />

          {/* 아이템 */}
          <div>
            <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-1">아이템 — {activeGroupLabel}</p>
            <div className="grid grid-cols-3 gap-1">
            <button
                onClick={revealRandom}
                disabled={!quiz}
                className="flex flex-col items-center justify-center aspect-square rounded-lg border-2 border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors gap-0.5 p-1"
              >
                <span className="text-xl">🎲</span>
                <span className="text-[9px] text-amber-700 font-semibold leading-tight text-center">랜덤 글자</span>
                <span className="text-[9px] text-amber-500">-100원</span>
              </button>
              <button
                onClick={() => setRevealDialogOpen(true)}
                disabled={!quiz}
                className="flex flex-col items-center justify-center aspect-square rounded-lg border-2 border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors gap-0.5 p-1"
              >
                <span className="text-xl">🎯</span>
                <span className="text-[9px] text-amber-700 font-semibold leading-tight text-center">원하는 칸</span>
                <span className="text-[9px] text-amber-500">-200원</span>
              </button>
              <button
                onClick={() => setConsonantDialogOpen(true)}
                disabled={!quiz}
                className="flex flex-col items-center justify-center aspect-square rounded-lg border-2 border-purple-300 bg-purple-50 hover:bg-purple-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors gap-0.5 p-1"
              >
                <span className="text-xl">🔤</span>
                <span className="text-[9px] text-purple-700 font-semibold leading-tight text-center">줄 자음</span>
                <span className="text-[9px] text-purple-500">-300원</span>
              </button>
            </div>
          </div>

          <Separator />

          {/* 도전 기록 */}
          {filteredHistory.length > 0 && (
            <div>
              <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wide mb-1">
                도전 기록 — {activeGroupLabel}
              </p>
              <div className="space-y-0.5 max-h-48 overflow-y-auto">
                {filteredHistory.map((h, i) => (
                  <div key={i} className="flex items-center justify-between text-xs py-0.5 border-b border-gray-50">
                    <span className="text-gray-600 truncate flex-1 mr-1">{h.input}</span>
                    <Badge variant="secondary"
                      className={h.result === "hit" ? "bg-green-100 text-green-700 text-[10px] px-1" : "bg-red-100 text-red-700 text-[10px] px-1"}>
                      {h.result === "hit" ? "✓" : "✗"}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* ── 메인: 가사 보드 ── */}
        <main className="flex-1 overflow-y-auto p-4 pb-24">
          {quiz ? (
            <>
              <TitleBoard quiz={quiz} revealed={revealed} largeChars />
              <LyricsBoard quiz={quiz} revealed={revealed} consonantHints={consonantHints} twoColumns largeChars />
            </>
          ) : (
            <div className="flex items-center justify-center h-full text-gray-400">
              <p className="text-sm">퀴즈를 선택하세요</p>
            </div>
          )}
        </main>
      </div>

      {/* ── 플로팅 하단: 도전 입력 (3단계) ── */}
      <div className="fixed bottom-0 left-56 right-0 z-20 bg-white border-t-2 border-red-300 shadow-2xl px-5 py-3">
        <div className="flex items-center gap-3 max-w-2xl mx-auto">
          <span className="text-sm font-bold text-red-600 shrink-0">도전 — {activeGroupLabel}</span>
          <Input
            value={challengeInput}
            onChange={(e) => setChallengeInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submitChallenge(); } }}
            placeholder="팀이 말한 단어 입력 후 Enter"
            className="border-red-200 h-13 flex-1 font-bold"
            style={{ fontSize: "1.25rem" }}
          />
          <span className="text-sm text-gray-400 shrink-0 whitespace-nowrap">
            {filteredHistory.length + 1}번째 도전 중
          </span>
          <Button
            onClick={submitChallenge}
            disabled={submitting || !challengeInput.trim()}
            className="bg-red-600 hover:bg-red-700 text-white shrink-0 h-11 text-base px-5"
          >
            입력 -10원
          </Button>
        </div>
      </div>

      {/* 원하는 칸 열기 다이얼로그 */}
      <Dialog open={revealDialogOpen} onOpenChange={setRevealDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>원하는 칸 열기 — 숨겨진 칸 클릭 (-200원, {activeGroupLabel})</DialogTitle>
          </DialogHeader>
          {quiz && <LyricsBoard quiz={quiz} revealed={revealed} onCharClick={handleRevealChar} consonantHints={consonantHints} />}
        </DialogContent>
      </Dialog>

      {/* 한 줄의 자음 공개 다이얼로그 */}
      <Dialog open={consonantDialogOpen} onOpenChange={setConsonantDialogOpen}>
        <DialogContent className="max-w-md max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>한 줄의 자음 공개 — 줄 선택 (-300원, {activeGroupLabel})</DialogTitle>
          </DialogHeader>
          {quiz && (
            <div className="space-y-3">
              {quiz.verses.map((verse, vi) => (
                <div key={vi}>
                  <p className="text-xs font-semibold text-amber-600 mb-1">{verse.label}</p>
                  <div className="flex flex-wrap gap-1">
                    {verse.lines.map((_, li) => (
                      <button
                        key={li}
                        className="px-3 py-2 rounded-lg border border-gray-200 hover:bg-purple-50 hover:border-purple-300 transition-colors text-sm font-medium text-gray-700"
                        onClick={() => revealLineConsonants(vi, li)}
                      >
                        {li + 1}번째 줄
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 게임 종료 결과 다이얼로그 */}
      <Dialog open={endDialogOpen} onOpenChange={setEndDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-amber-700 text-lg">게임 종료 결과</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            {/* 완성도 */}
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">가사+제목 완성도</p>
              <div className="flex items-end justify-between mb-1">
                <span className="text-3xl font-extrabold text-amber-600">{endPct}%</span>
                <span className="text-sm text-gray-500">{endRevealed} / {endTotal}칸</span>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-3 overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full transition-all duration-500"
                  style={{ width: `${endPct}%` }}
                />
              </div>
            </div>

            {/* 조별 화폐 사용 내역 */}
            <div>
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">조별 화폐 사용 내역</p>
              <div className="space-y-1.5">
                {GROUPS.map((g) => {
                  const remaining = groups[g.id]?.currency ?? INITIAL_CURRENCY;
                  const spent = Math.max(0, INITIAL_CURRENCY - remaining);
                  return (
                    <div key={g.id} className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2">
                      <span className="text-sm font-semibold text-gray-700">{g.label}</span>
                      <div className="text-right">
                        <span className="text-sm font-bold text-red-500">-{spent.toLocaleString()}원</span>
                        <span className="text-xs text-gray-400 ml-2">잔액 {remaining.toLocaleString()}원</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="flex gap-2 mt-2">
            <Button variant="outline" className="flex-1" onClick={() => setEndDialogOpen(false)}>취소</Button>
            <Button
              className="flex-1 bg-amber-600 hover:bg-amber-700 text-white"
              onClick={async () => { await setPhase("종료"); setEndDialogOpen(false); }}
            >
              종료 확정
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 전체 초기화 확인 다이얼로그 */}
      <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-red-600">전체 초기화</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600">
            게임 상태, 공개된 가사, 모든 플레이어 기록, 도전 기록, 화폐가 모두 초기화됩니다.<br />
            <strong>이 작업은 되돌릴 수 없습니다.</strong>
          </p>
          <div className="flex gap-2 mt-2">
            <Button variant="outline" className="flex-1" onClick={() => setResetDialogOpen(false)}>취소</Button>
            <Button variant="destructive" className="flex-1" onClick={resetAll}>초기화 실행</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
