"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { ref, onValue, update, push, off, runTransaction } from "firebase/database";
import { db } from "@/lib/firebase";
import { useGameStore } from "@/store/gameStore";
import { GameState, Quiz, RevealedChars, Player, Group, InputRecord } from "@/lib/types";
import {
  findRevealPositions,
  getActualRemaining,
  formatTime,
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
import { toast } from "sonner";

const PHASE_LABELS: Record<string, string> = {
  준비: "게임 준비 중",
  "1단계": "1단계 탐색",
  "2단계": "2단계 협의",
  "3단계": "3단계 도전",
  종료: "게임 종료",
};

export default function GamePage() {
  const router = useRouter();
  const player = useGameStore((s) => s.player);
  const clearPlayer = useGameStore((s) => s.clearPlayer);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  const [gameState, setGameState] = useState<GameState | null>(null);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [sharedRevealed, setSharedRevealed] = useState<RevealedChars>({}); // 조별 공개 (3단계)
  const [personalRevealed, setPersonalRevealed] = useState<RevealedChars>({}); // 개인 공개 (1단계)
  const [playerData, setPlayerData] = useState<Player | null>(null);
  const [group, setGroup] = useState<Group | null>(null);
  const [consonantHints, setConsonantHints] = useState<Record<string, string>>({});
  const [history, setHistory] = useState<InputRecord[]>([]);
  const [inputVal, setInputVal] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (mounted && !player) router.push("/");
  }, [mounted, player, router]);

  useEffect(() => {
    const r = ref(db, "gameState");
    const unsub = onValue(r, (snap) => {
      if (snap.exists()) setGameState(snap.val());
    });
    return () => off(r, "value", unsub);
  }, []);

  useEffect(() => {
    if (!gameState?.currentQuizId) {
      setQuiz(null);
      setSharedRevealed({});
      setPersonalRevealed({});
      return;
    }
    const qid = gameState.currentQuizId;
    const qRef = ref(db, `quizzes/${qid}`);
    const rRef = ref(db, `revealedChars/${qid}`);
    const quizUnsub = onValue(qRef, (snap) => {
      if (snap.exists()) setQuiz(snap.val());
    });
    const revUnsub = onValue(rRef, (snap) => {
      setSharedRevealed(snap.exists() ? snap.val() : {});
    });
    return () => {
      off(qRef, "value", quizUnsub);
      off(rRef, "value", revUnsub);
    };
  }, [gameState?.currentQuizId]);

  // 자음 힌트 구독
  useEffect(() => {
    if (!gameState?.currentQuizId) {
      setConsonantHints({});
      return;
    }
    const r = ref(db, `consonantHints/${gameState.currentQuizId}`);
    const unsub = onValue(r, (snap) => {
      setConsonantHints(snap.exists() ? snap.val() : {});
    });
    return () => off(r, "value", unsub);
  }, [gameState?.currentQuizId]);

  // 개인 공개 상태 구독
  useEffect(() => {
    if (!player || !gameState?.currentQuizId) {
      setPersonalRevealed({});
      return;
    }
    const r = ref(db, `personalRevealedChars/${gameState.currentQuizId}/${player.id}`);
    const unsub = onValue(r, (snap) => {
      setPersonalRevealed(snap.exists() ? snap.val() : {});
    });
    return () => off(r, "value", unsub);
  }, [player, gameState?.currentQuizId]);

  useEffect(() => {
    if (!player) return;
    const r = ref(db, `players/${player.id}`);
    const unsub = onValue(r, (snap) => {
      if (snap.exists()) setPlayerData({ id: player.id, ...snap.val() });
    });
    return () => off(r, "value", unsub);
  }, [player]);

  useEffect(() => {
    if (!player) return;
    const r = ref(db, `groups/${player.groupId}`);
    const unsub = onValue(r, (snap) => {
      if (snap.exists()) setGroup(snap.val());
    });
    return () => off(r, "value", unsub);
  }, [player]);

  useEffect(() => {
    if (!player) return;
    const r = ref(db, `inputHistory/${player.id}`);
    const unsub = onValue(r, (snap) => {
      if (snap.exists()) {
        const data = snap.val() as Record<string, InputRecord>;
        const list = Object.values(data).sort((a, b) => b.timestamp - a.timestamp);
        setHistory(list.slice(0, 30));
      } else {
        setHistory([]);
      }
    });
    return () => off(r, "value", unsub);
  }, [player]);

  const phase = gameState?.phase;
  const attemptsLeft = playerData?.attemptsLeft ?? 0;
  const currency = group?.currency ?? 0;

  const canInput = (phase === "1단계" || phase === "3단계") && !gameState?.locked && quiz !== null;

  const handleSubmit = useCallback(async () => {
    if (submittingRef.current) return;
    if (!inputVal.trim() || !quiz || !player || !playerData || !gameState) return;
    if (!canInput) return;
    if (playerData.attemptsLeft <= 0) {
      toast.error("남은 기회가 없습니다. 돋보기를 구입하세요.");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    const trimmed = inputVal.trim();

    try {
      const isDuplicate = history.some((h) => h.input === trimmed);
      if (isDuplicate) {
        await push(ref(db, `inputHistory/${player.id}`), {
          input: trimmed,
          result: "duplicate",
          revealedCount: 0,
          timestamp: Date.now(),
        });
        toast.info("이미 입력한 단어입니다. (기회 차감 없음)");
        setInputVal("");
        return;
      }

      const positions = findRevealPositions(quiz, trimmed);
      const matchedCount = positions.length;
      const result = matchedCount > 0 ? "hit" : "miss";

      // 개인 게임판에만 공개 반영 (sharedRevealed에는 반영 안 함)
      if (result === "hit" && gameState.currentQuizId) {
        const personalUpdates: Record<string, boolean> = {};
        positions.forEach((k) => {
          personalUpdates[`personalRevealedChars/${gameState.currentQuizId}/${player.id}/${k}`] = true;
        });
        await update(ref(db), personalUpdates);
      }

      await update(ref(db, `players/${player.id}`), {
        attemptsLeft: playerData.attemptsLeft - 1,
      });
      await push(ref(db, `inputHistory/${player.id}`), {
        input: trimmed,
        result,
        revealedCount: matchedCount,
        timestamp: Date.now(),
      });

      if (result === "hit") toast.success(`가사에 포함! (${matchedCount}글자 공개)`);
      else toast.error("가사에 없는 단어입니다.");

      setInputVal("");
    } catch (e) {
      console.error(e);
      toast.error("오류가 발생했습니다.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [inputVal, quiz, player, playerData, gameState, canInput, history]);

  const handleBuyMagnifier = async () => {
    if (!player || !playerData) return;
    if (currency < 100) {
      toast.error("화폐가 부족합니다. (100원 필요)");
      return;
    }
    try {
      await Promise.all([
        update(ref(db, `players/${player.id}`), {
          attemptsLeft: playerData.attemptsLeft + 10,
        }),
        runTransaction(ref(db, `groups/${player.groupId}/currency`), (cur) =>
          Math.max(0, (cur ?? 0) - 100)
        ),
      ]);
      toast.success("돋보기 10회 구입! (-100원)");
    } catch (e) {
      console.error(e);
    }
  };

  // NavBar 타이머: 매 500ms 갱신
  const [navTimerDisplay, setNavTimerDisplay] = useState("--:--");
  const [navTimerUrgent, setNavTimerUrgent] = useState(false);
  useEffect(() => {
    const tick = () => {
      if (!gameState?.timer) return;
      const rem = getActualRemaining(
        gameState.timer.remainingSeconds,
        gameState.timer.running,
        gameState.timer.startedAt
      );
      setNavTimerDisplay(formatTime(Math.max(0, rem)));
      setNavTimerUrgent(rem <= 60 && gameState.timer.running);
    };
    tick();
    if (!gameState?.timer?.running) return;
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [gameState?.timer]);

  if (!mounted || !player) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-amber-50">
        <p className="text-amber-500 text-sm">로딩 중...</p>
      </div>
    );
  }

  // 개인 + 조별 공개를 합쳐서 개인 게임판에 표시
  const mergedRevealed: RevealedChars = { ...sharedRevealed, ...personalRevealed };

  // 제목 포함 전체 글자 수
  const lyricsTotal = quiz ? getTotalCharCount(quiz) : 0;
  const titleTotal = quiz ? getTitleCharCount(quiz) : 0;
  const totalChars = lyricsTotal + titleTotal;
  // 조별 공개 현황은 sharedRevealed 기준, 개인 게임판은 merged 기준
  const sharedRevealedCount = quiz
    ? getRevealedCharCount(quiz, sharedRevealed) + getTitleRevealedCount(quiz, sharedRevealed)
    : 0;
  const myRevealedCount = quiz
    ? getRevealedCharCount(quiz, mergedRevealed) + getTitleRevealedCount(quiz, mergedRevealed)
    : 0;
  const progressPct = totalChars > 0 ? Math.round((sharedRevealedCount / totalChars) * 100) : 0;
  const myProgressPct = totalChars > 0 ? Math.round((myRevealedCount / totalChars) * 100) : 0;

  return (
    <div className="relative min-h-screen bg-amber-50">
      {/* 잠금 오버레이 */}
      {gameState?.locked && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center">
          <div className="bg-white rounded-2xl p-8 text-center shadow-2xl">
            <div className="text-5xl mb-3">🔒</div>
            <p className="text-xl font-bold text-gray-800">잠금 상태입니다</p>
            <p className="text-sm text-gray-500 mt-1">진행자가 해제할 때까지 기다려주세요.</p>
          </div>
        </div>
      )}

      {/* ── 상단 NavBar ── */}
      <header className="sticky top-0 z-20 bg-amber-700 text-white shadow-md">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          {/* 왼쪽: 제목 + 페이즈 */}
          <div className="flex-1 min-w-0">
            <p className="font-bold text-base leading-tight truncate">
              {quiz ? "🎵 찬양 퀴즈" : "퀴즈 대기 중"}
            </p>
            <p className="text-amber-200 text-xs mt-0.5">
              {player.name} · {group?.name ?? ""}
            </p>
          </div>

          {/* 오른쪽: 타이머 + 화폐 + 페이즈 + 새로고침 */}
          <div className="flex items-center gap-1.5 shrink-0">
            {phase && phase !== "준비" && phase !== "종료" && (
              <Badge className="bg-amber-600 text-white border-amber-500 text-xs px-1.5">
                {PHASE_LABELS[phase]}
              </Badge>
            )}
            {/* 타이머 (NavBar에 항상 표시, 매 500ms 갱신) */}
            {gameState?.timer && phase !== "준비" && phase !== "종료" && (
              <span
                className={[
                  "font-mono font-bold text-sm px-2 py-0.5 rounded tabular-nums",
                  navTimerUrgent
                    ? "bg-red-600 text-white animate-pulse"
                    : "bg-amber-800 text-amber-100",
                ].join(" ")}
              >
                {navTimerDisplay}
              </span>
            )}
            {/* 조 화폐 (모바일 NavBar에 항상 표시) */}
            <span className="text-xs bg-amber-800 rounded px-2 py-0.5 text-amber-100 font-medium">
              {currency.toLocaleString()}원
            </span>
            <button
              onClick={() => window.location.reload()}
              className="text-amber-200 hover:text-white text-lg px-1"
              aria-label="새로고침"
            >
              ↺
            </button>
            <button
              onClick={() => { clearPlayer(); router.push("/"); }}
              className="text-amber-200 hover:text-white text-xs px-1 border border-amber-500 rounded px-2 py-0.5"
              aria-label="로그아웃"
            >
              나가기
            </button>
          </div>
        </div>

        {/* 프로그레스 바 (NavBar 하단에 붙임) */}
        {quiz && (
          <div className="h-1 bg-amber-800">
            <div
              className="h-full bg-amber-300 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}
      </header>

      {/* ── 메인 컨텐츠 ── */}
      {/* 모바일: 하단 플로팅 바 높이만큼 패딩 */}
      <div className="flex flex-col md:flex-row gap-4 p-4 max-w-6xl mx-auto pb-36 md:pb-4">

        {/* 가사 보드 */}
        <div className="flex-1 min-w-0">
          {phase === "준비" && (
            <div className="flex flex-col items-center justify-center h-52 text-amber-400">
              <div className="text-4xl mb-3">⏳</div>
              <p className="text-base font-medium">진행자가 게임을 시작하면 시작됩니다.</p>
            </div>
          )}
          {phase === "종료" && (
            <div className="flex flex-col items-center justify-center h-52 text-amber-600">
              <div className="text-4xl mb-3">🎉</div>
              <p className="text-lg font-bold">게임이 종료되었습니다!</p>
            </div>
          )}
          {quiz && (
            <>
              {/* 내 진행 현황 */}
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-amber-600 font-medium">내 게임판 (제목 포함)</span>
                <span className="text-xs text-amber-500">
                  {myRevealedCount}/{totalChars}칸 ({myProgressPct}%)
                </span>
              </div>
              <div className="mb-1 bg-amber-200 rounded-full h-1.5 overflow-hidden">
                <div className="h-full bg-amber-500 transition-all duration-500 rounded-full"
                  style={{ width: `${myProgressPct}%` }} />
              </div>
              {/* 조별 공개 현황 (헤더 프로그레스바와 동기화) */}
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-gray-400">조별 공개 (제목 포함)</span>
                <span className="text-xs text-gray-400">{sharedRevealedCount}/{totalChars}칸 ({progressPct}%)</span>
              </div>
              {/* 제목 보드 */}
              <TitleBoard quiz={quiz} revealed={mergedRevealed} />
              {/* 개인(personal) + 조별(shared) 합친 게임판 */}
              <LyricsBoard quiz={quiz} revealed={mergedRevealed} consonantHints={consonantHints} />
            </>
          )}

          {/* 모바일에서만: 검색 기록 (가사 아래) */}
          {history.length > 0 && (
            <div className="mt-4 md:hidden bg-white rounded-xl border border-amber-200 p-3 shadow-sm">
              <p className="text-xs font-semibold text-amber-600 mb-2">내 검색 기록</p>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {history.map((h, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between text-xs py-1 border-b border-amber-50 last:border-0"
                  >
                    <span className="font-medium text-gray-700">{h.input}</span>
                    <Badge
                      variant="secondary"
                      className={
                        h.result === "hit"
                          ? "bg-green-100 text-green-700 text-xs"
                          : h.result === "miss"
                          ? "bg-red-100 text-red-700 text-xs"
                          : "bg-gray-100 text-gray-500 text-xs"
                      }
                    >
                      {h.result === "hit"
                        ? `포함 ${h.revealedCount}자`
                        : h.result === "miss"
                        ? "없음"
                        : "중복"}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── 데스크탑 전용 오른쪽 패널 ── */}
        <div className="hidden md:flex md:flex-col w-72 space-y-3">
          {/* 내 정보 */}
          <div className="bg-white rounded-xl border border-amber-200 p-3 shadow-sm">
            <p className="text-xs text-amber-500 font-medium mb-1">내 정보</p>
            <p className="font-bold text-amber-800">
              {player.name}{" "}
              <span className="font-normal text-sm text-amber-500">({group?.name ?? ""})</span>
            </p>
            <div className="flex items-center justify-between mt-2 text-sm">
              <span className="text-gray-600">
                돋보기:{" "}
                <strong className={attemptsLeft <= 3 && attemptsLeft > 0 ? "text-orange-500" : attemptsLeft === 0 ? "text-red-500" : "text-amber-700"}>
                  {attemptsLeft}회
                </strong>
              </span>
              <span className="text-gray-600">
                화폐:{" "}
                <strong className="text-amber-700">{currency.toLocaleString()}원</strong>
              </span>
            </div>
            {attemptsLeft === 0 && (phase === "1단계" || phase === "3단계") && (
              <div className="mt-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleBuyMagnifier}
                  className="w-full text-xs border-amber-400 text-amber-700 h-7"
                >
                  돋보기 10회 구입 (-100원)
                </Button>
              </div>
            )}
          </div>

          {/* 페이즈 안내 */}
          {phase === "2단계" && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-center">
              <p className="text-blue-700 font-semibold text-sm">협의 단계</p>
              <p className="text-blue-500 text-xs mt-1">팀원들과 토론하세요.</p>
            </div>
          )}
          {phase === "3단계" && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-center">
              <p className="text-red-700 font-semibold text-sm">도전 단계</p>
              <p className="text-red-500 text-xs mt-1">돋보기 사용 가능 · 진행자에게 말로 도전!</p>
            </div>
          )}

          {/* 타이머 (데스크탑) */}
          {gameState?.timer && phase !== "준비" && phase !== "종료" && (
            <div className="flex justify-center">
              <Timer timer={gameState.timer} />
            </div>
          )}

          {/* 입력 (데스크탑) */}
          {canInput && (
            <div className="bg-white rounded-xl border border-amber-200 p-3 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-amber-600">개인 돋보기</p>
                <span className="text-xs text-gray-400">조별 진행에 반영 안 됨</span>
              </div>
              <div className="flex gap-2">
                <Input
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); handleSubmit(); }
                  }}
                  placeholder="글자 또는 단어 입력"
                  className="border-amber-300 text-sm"
                />
                <Button
                  onClick={handleSubmit}
                  disabled={submitting || !inputVal.trim()}
                  size="sm"
                  className="bg-amber-600 hover:bg-amber-700 text-white shrink-0"
                >
                  검색
                </Button>
              </div>
              {attemptsLeft === 0 && (
                <p className="text-xs text-red-500">기회가 소진됐습니다.</p>
              )}
            </div>
          )}

          {/* 검색 기록 (데스크탑) */}
          {history.length > 0 && (
            <div className="bg-white rounded-xl border border-amber-200 p-3 shadow-sm">
              <p className="text-xs font-semibold text-amber-600 mb-2">내 검색 기록</p>
              <div className="space-y-1 max-h-52 overflow-y-auto">
                {history.map((h, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between text-xs py-1 border-b border-amber-50 last:border-0"
                  >
                    <span className="font-medium text-gray-700">{h.input}</span>
                    <Badge
                      variant="secondary"
                      className={
                        h.result === "hit"
                          ? "bg-green-100 text-green-700"
                          : h.result === "miss"
                          ? "bg-red-100 text-red-700"
                          : "bg-gray-100 text-gray-500"
                      }
                    >
                      {h.result === "hit"
                        ? `포함 ${h.revealedCount}자`
                        : h.result === "miss"
                        ? "없음"
                        : "중복"}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── 모바일 전용 플로팅 하단 바 ── */}
      <div className="fixed bottom-0 inset-x-0 z-30 md:hidden">
        <div className="bg-white border-t-2 border-amber-300 shadow-2xl px-4 pt-3 pb-safe pb-4">
          {/* 정보 행 */}
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-gray-500">돋보기</span>
              <strong
                className={[
                  "text-base",
                  attemptsLeft === 0
                    ? "text-red-500"
                    : attemptsLeft <= 3
                    ? "text-orange-500"
                    : "text-amber-700",
                ].join(" ")}
              >
                {attemptsLeft}회
              </strong>
            </div>

            {/* 기회 소진 시 구입 버튼 */}
            {attemptsLeft === 0 && (phase === "1단계" || phase === "3단계") && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleBuyMagnifier}
                className="text-xs border-amber-400 text-amber-700 h-7 px-2"
              >
                +10회 (-100원)
              </Button>
            )}

            {/* 페이즈 안내 텍스트 (입력 불가 시) */}
            {phase === "2단계" && (
              <span className="text-xs text-blue-600 font-medium">협의 단계 · 입력 비활성화</span>
            )}
            {(phase === "준비" || phase === "종료") && (
              <span className="text-xs text-gray-400">{PHASE_LABELS[phase ?? "준비"]}</span>
            )}
          </div>

          {/* 입력 행 */}
          {canInput ? (
            <div className="flex gap-2">
              <Input
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); handleSubmit(); }
                }}
                placeholder="단어 입력 (조별 진행에 반영 안 됨)"
                className="border-amber-300 text-sm h-10"
                disabled={attemptsLeft === 0}
              />
              <Button
                onClick={handleSubmit}
                disabled={submitting || !inputVal.trim() || attemptsLeft === 0}
                className="bg-amber-600 hover:bg-amber-700 text-white h-10 px-4 shrink-0"
              >
                검색
              </Button>
            </div>
          ) : (
            <div className="h-1" />
          )}
        </div>
      </div>
    </div>
  );
}
