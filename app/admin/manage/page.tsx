"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ref, onValue, off, update, remove, set, push } from "firebase/database";
import { signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firebase";
import { Quiz, Group, Player, Verse } from "@/lib/types";
import { INITIAL_QUIZZES, INITIAL_GAME_STATE, INITIAL_GROUPS } from "@/lib/quizData";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";

const GROUP_LABELS: Record<string, string> = {
  group1: "1조",
  group2: "2조",
  group3: "3조",
};

export default function AdminManagePage() {
  const [groups, setGroups] = useState<Record<string, Group>>({});
  const [players, setPlayers] = useState<Record<string, Omit<Player, "id">>>({});
  const [quizzes, setQuizzes] = useState<Record<string, Quiz>>({});
  const [registeredMembers, setRegisteredMembers] = useState<Record<string, Record<string, string>>>({});
  const [newMemberName, setNewMemberName] = useState<Record<string, string>>({ group1: "", group2: "", group3: "" });
  const [adjustAmounts, setAdjustAmounts] = useState<Record<string, number>>({
    group1: 0,
    group2: 0,
    group3: 0,
  });
  const [editQuiz, setEditQuiz] = useState<Quiz | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);

  useEffect(() => {
    const gRef = ref(db, "groups");
    const pRef = ref(db, "players");
    const qRef = ref(db, "quizzes");
    const mRef = ref(db, "registeredMembers");
    const gUnsub = onValue(gRef, (snap) => {
      if (snap.exists()) setGroups(snap.val());
    });
    const pUnsub = onValue(pRef, (snap) => {
      if (snap.exists()) setPlayers(snap.val());
    });
    const qUnsub = onValue(qRef, (snap) => {
      if (snap.exists()) setQuizzes(snap.val());
    });
    const mUnsub = onValue(mRef, (snap) => {
      setRegisteredMembers(snap.exists() ? snap.val() : {});
    });
    return () => {
      off(gRef, "value", gUnsub);
      off(pRef, "value", pUnsub);
      off(qRef, "value", qUnsub);
      off(mRef, "value", mUnsub);
    };
  }, []);

  async function seedData() {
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
      toast.success("초기 데이터가 설정되었습니다.");
    } catch (e) {
      console.error(e);
      toast.error("오류가 발생했습니다.");
    }
  }

  async function adjustCurrency(groupId: string, delta: number) {
    const cur = groups[groupId]?.currency ?? 0;
    await update(ref(db, `groups/${groupId}`), { currency: Math.max(0, cur + delta) });
    toast.success(`${GROUP_LABELS[groupId]} 화폐 조정: ${delta > 0 ? "+" : ""}${delta}원`);
  }

  async function setCurrencyDirect(groupId: string, amount: number) {
    await update(ref(db, `groups/${groupId}`), { currency: Math.max(0, amount) });
    toast.success(`${GROUP_LABELS[groupId]} 화폐 설정: ${amount}원`);
  }

  async function addMember(groupId: string) {
    const name = newMemberName[groupId]?.trim();
    if (!name) return;
    const existing = Object.values(registeredMembers[groupId] ?? {});
    if (existing.includes(name)) {
      toast.error("이미 등록된 이름입니다.");
      return;
    }
    await push(ref(db, `registeredMembers/${groupId}`), name);
    setNewMemberName((prev) => ({ ...prev, [groupId]: "" }));
    toast.success(`${name} 등록 완료`);
  }

  async function deleteMember(groupId: string, key: string) {
    await remove(ref(db, `registeredMembers/${groupId}/${key}`));
    toast.success("삭제됐습니다.");
  }

  async function deletePlayer(playerId: string) {
    await remove(ref(db, `players/${playerId}`));
    toast.success("플레이어가 삭제됐습니다.");
  }

  async function resetPlayerAttempts(playerId: string) {
    await update(ref(db, `players/${playerId}`), { attemptsLeft: 10 });
    toast.success("기회가 초기화됐습니다.");
  }

  function openEditQuiz(quiz: Quiz) {
    setEditQuiz(JSON.parse(JSON.stringify(quiz)));
    setEditDialogOpen(true);
  }

  async function saveQuiz() {
    if (!editQuiz) return;
    await set(ref(db, `quizzes/${editQuiz.id}`), editQuiz);
    toast.success("퀴즈가 저장됐습니다.");
    setEditDialogOpen(false);
  }

  async function clearRevealedChars(quizId: string) {
    await Promise.all([
      remove(ref(db, `revealedChars/${quizId}`)),
      remove(ref(db, `personalRevealedChars/${quizId}`)),
    ]);
    toast.success("공개된 글자가 초기화됐습니다.");
  }

  const playersByGroup = Object.entries(players).reduce<Record<string, Player[]>>((acc, [id, p]) => {
    if (!acc[p.groupId]) acc[p.groupId] = [];
    acc[p.groupId].push({ id, name: p.name, groupId: p.groupId, attemptsLeft: p.attemptsLeft });
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-xl font-bold text-gray-800">관리 도구</h1>
          <div className="flex gap-2">
            <Link href="/admin/game">
              <Button variant="outline" size="sm">게임 패널</Button>
            </Link>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => { await signOut(auth); }}
            >
              로그아웃
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={seedData}
            >
              초기 데이터 설정
            </Button>
          </div>
        </div>

        <Tabs defaultValue="users">
          <TabsList className="mb-4">
            <TabsTrigger value="users">사용자</TabsTrigger>
            <TabsTrigger value="currency">화폐</TabsTrigger>
            <TabsTrigger value="quizzes">퀴즈</TabsTrigger>
          </TabsList>

          {/* Users tab */}
          <TabsContent value="users" className="space-y-4">
            {/* 멤버 사전 등록 */}
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">멤버 사전 등록 (로그인 화면에 표시)</p>
            {["group1", "group2", "group3"].map((gid) => {
              const members = registeredMembers[gid] ?? {};
              return (
                <Card key={gid}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base text-amber-700">{GROUP_LABELS[gid]}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {/* 등록된 이름 목록 */}
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(members).map(([key, name]) => (
                        <div key={key} className="flex items-center gap-1 bg-amber-50 border border-amber-200 rounded-full pl-3 pr-1 py-0.5">
                          <span className="text-sm text-amber-800 font-medium">{name}</span>
                          <button
                            onClick={() => deleteMember(gid, key)}
                            className="w-5 h-5 flex items-center justify-center rounded-full hover:bg-red-100 text-gray-400 hover:text-red-500 text-xs transition-colors"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                      {Object.keys(members).length === 0 && (
                        <p className="text-sm text-gray-400">등록된 이름 없음</p>
                      )}
                    </div>
                    {/* 이름 추가 */}
                    <div className="flex gap-2">
                      <Input
                        placeholder="이름 입력"
                        value={newMemberName[gid] ?? ""}
                        onChange={(e) => setNewMemberName((prev) => ({ ...prev, [gid]: e.target.value }))}
                        onKeyDown={(e) => e.key === "Enter" && addMember(gid)}
                        className="border-amber-200 text-sm h-8"
                      />
                      <Button size="sm" className="h-8 bg-amber-600 hover:bg-amber-700 text-white shrink-0" onClick={() => addMember(gid)}>
                        추가
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}

            <Separator />

            {/* 접속 중인 플레이어 */}
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">접속 중인 플레이어</p>
            {["group1", "group2", "group3"].map((gid) => (
              <Card key={gid}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base text-amber-700">
                    {GROUP_LABELS[gid]}{" "}
                    <span className="text-sm font-normal text-gray-500">
                      ({playersByGroup[gid]?.length ?? 0}명)
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {!playersByGroup[gid]?.length && (
                    <p className="text-sm text-gray-400">참가자 없음</p>
                  )}
                  <div className="space-y-2">
                    {(playersByGroup[gid] ?? []).map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between border rounded-lg p-2 text-sm"
                      >
                        <div>
                          <span className="font-medium text-gray-800">{p.name}</span>
                          <span className="ml-2 text-xs text-gray-500">
                            돋보기 기회 {p.attemptsLeft}회
                          </span>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => resetPlayerAttempts(p.id)}
                          >
                            초기화
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-7 text-xs"
                            onClick={() => deletePlayer(p.id)}
                          >
                            삭제
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          {/* Currency tab */}
          <TabsContent value="currency" className="space-y-4">
            {["group1", "group2", "group3"].map((gid) => (
              <Card key={gid}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base text-amber-700 flex items-center justify-between">
                    <span>{GROUP_LABELS[gid]}</span>
                    <span className="text-2xl font-bold text-amber-600">
                      {groups[gid]?.currency ?? 0}원
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex gap-2 flex-wrap">
                    {[100, 200, 500, 1000].map((amt) => (
                      <Button
                        key={amt}
                        size="sm"
                        variant="outline"
                        className="border-green-300 text-green-700 hover:bg-green-50"
                        onClick={() => adjustCurrency(gid, amt)}
                      >
                        +{amt}
                      </Button>
                    ))}
                    {[100, 200, 500].map((amt) => (
                      <Button
                        key={amt}
                        size="sm"
                        variant="outline"
                        className="border-red-300 text-red-600 hover:bg-red-50"
                        onClick={() => adjustCurrency(gid, -amt)}
                      >
                        -{amt}
                      </Button>
                    ))}
                  </div>
                  <Separator />
                  <div className="flex items-center gap-2">
                    <Label className="shrink-0 text-sm">직접 설정</Label>
                    <Input
                      type="number"
                      value={adjustAmounts[gid] ?? 0}
                      onChange={(e) =>
                        setAdjustAmounts((prev) => ({ ...prev, [gid]: Number(e.target.value) }))
                      }
                      className="w-28 border-amber-200"
                      min={0}
                    />
                    <span className="text-sm text-gray-500">원</span>
                    <Button
                      size="sm"
                      onClick={() => setCurrencyDirect(gid, adjustAmounts[gid] ?? 0)}
                    >
                      설정
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          {/* Quizzes tab */}
          <TabsContent value="quizzes" className="space-y-4">
            {Object.values(quizzes).map((q) => (
              <Card key={q.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base text-amber-700">{q.title}</CardTitle>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs"
                        onClick={() => openEditQuiz(q)}
                      >
                        편집
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs border-red-300 text-red-600 hover:bg-red-50"
                        onClick={() => clearRevealedChars(q.id)}
                      >
                        공개 초기화
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="space-y-1">
                    {q.verses.map((v, i) => (
                      <div key={i} className="text-sm text-gray-600">
                        <Badge variant="secondary" className="mr-1 text-xs">
                          {v.label}
                        </Badge>
                        {v.lines.join(" / ")}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
            {Object.keys(quizzes).length === 0 && (
              <div className="text-center py-8 text-gray-400">
                <p>퀴즈가 없습니다.</p>
                <p className="text-sm mt-1">
                  상단의 &quot;초기 데이터 설정&quot; 버튼을 눌러 기본 데이터를 등록하세요.
                </p>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Quiz edit dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>퀴즈 편집</DialogTitle>
          </DialogHeader>
          {editQuiz && (
            <div className="space-y-4">
              <div>
                <Label>제목</Label>
                <Input
                  value={editQuiz.title}
                  onChange={(e) =>
                    setEditQuiz((q) => q ? { ...q, title: e.target.value } : q)
                  }
                  className="mt-1"
                />
              </div>
              {editQuiz.verses.map((verse, vi) => (
                <div key={vi} className="border rounded-lg p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <Label className="shrink-0">절 이름</Label>
                    <Input
                      value={verse.label}
                      onChange={(e) => {
                        const verses = [...editQuiz.verses];
                        verses[vi] = { ...verses[vi], label: e.target.value };
                        setEditQuiz({ ...editQuiz, verses });
                      }}
                      className="w-24"
                    />
                    <Button
                      size="sm"
                      variant="destructive"
                      className="ml-auto text-xs"
                      onClick={() => {
                        const verses = editQuiz.verses.filter((_, i) => i !== vi);
                        setEditQuiz({ ...editQuiz, verses });
                      }}
                    >
                      절 삭제
                    </Button>
                  </div>
                  {verse.lines.map((line, li) => (
                    <div key={li} className="flex gap-2">
                      <Input
                        value={line}
                        onChange={(e) => {
                          const verses = [...editQuiz.verses];
                          const lines = [...verses[vi].lines];
                          lines[li] = e.target.value;
                          verses[vi] = { ...verses[vi], lines };
                          setEditQuiz({ ...editQuiz, verses });
                        }}
                        className="text-sm"
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        className="shrink-0 text-xs"
                        onClick={() => {
                          const verses = [...editQuiz.verses];
                          verses[vi].lines = verse.lines.filter((_, i) => i !== li);
                          setEditQuiz({ ...editQuiz, verses });
                        }}
                      >
                        ✕
                      </Button>
                    </div>
                  ))}
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full text-xs"
                    onClick={() => {
                      const verses = [...editQuiz.verses];
                      verses[vi].lines = [...verses[vi].lines, ""];
                      setEditQuiz({ ...editQuiz, verses });
                    }}
                  >
                    + 줄 추가
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  setEditQuiz({
                    ...editQuiz,
                    verses: [...editQuiz.verses, { label: `${editQuiz.verses.length + 1}절`, lines: [""] }],
                  });
                }}
              >
                + 절 추가
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)}>취소</Button>
            <Button onClick={saveQuiz} className="bg-amber-600 hover:bg-amber-700 text-white">
              저장
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
