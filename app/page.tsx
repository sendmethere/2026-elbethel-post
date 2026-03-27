"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ref, set, get, onValue, off } from "firebase/database";
import { db } from "@/lib/firebase";
import { useGameStore } from "@/store/gameStore";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

const GROUPS = [
  { id: "group1", name: "1조" },
  { id: "group2", name: "2조" },
  { id: "group3", name: "3조" },
];

export default function LoginPage() {
  const router = useRouter();
  const setPlayer = useGameStore((s) => s.setPlayer);
  const [groupId, setGroupId] = useState("");
  const [loading, setLoading] = useState(false);
  // registeredMembers: { groupId: { pushKey: name } }
  const [registeredMembers, setRegisteredMembers] = useState<Record<string, Record<string, string>>>({});

  useEffect(() => {
    const r = ref(db, "registeredMembers");
    const unsub = onValue(r, (snap) => {
      setRegisteredMembers(snap.exists() ? snap.val() : {});
    });
    return () => off(r, "value", unsub);
  }, []);

  const namesForGroup: string[] = groupId
    ? Object.values(registeredMembers[groupId] ?? {})
    : [];

  async function handleLogin(name: string) {
    if (!groupId) return;
    setLoading(true);
    try {
      const playerId = `${groupId}_${name}`;
      const playerRef = ref(db, `players/${playerId}`);
      const snap = await get(playerRef);
      if (!snap.exists()) {
        await set(playerRef, { name, groupId, attemptsLeft: 10 });
      }
      setPlayer({ id: playerId, name, groupId });
      router.push("/game");
    } catch (e) {
      console.error(e);
      toast.error("접속 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-b from-amber-50 to-amber-100 p-4">
      <Card className="w-full max-w-sm border-amber-300 shadow-xl">
        <CardHeader className="text-center pb-2">
          <div className="text-4xl mb-2">✝️</div>
          <CardTitle className="text-xl font-bold text-amber-800 leading-snug">
            찬양맡은 자
          </CardTitle>
          <p className="text-xs text-amber-500 mt-1 font-medium tracking-wide">2026 엘벧엘 수련회 POST</p>
        </CardHeader>
        <CardContent className="space-y-5 pt-4">

          {/* 조 선택 */}
          <div>
            <p className="text-sm font-medium text-amber-800 mb-2">조 선택</p>
            <div className="grid grid-cols-3 gap-2">
              {GROUPS.map((g) => (
                <Button
                  key={g.id}
                  variant={groupId === g.id ? "default" : "outline"}
                  onClick={() => setGroupId(g.id)}
                  className={[
                    "h-12 text-base font-bold",
                    groupId === g.id
                      ? "bg-amber-600 hover:bg-amber-700 text-white border-amber-600"
                      : "border-amber-300 text-amber-700 hover:bg-amber-50",
                  ].join(" ")}
                >
                  {g.name}
                </Button>
              ))}
            </div>
          </div>

          {/* 이름 선택 */}
          {groupId && (
            <div>
              <p className="text-sm font-medium text-amber-800 mb-2">이름 선택</p>
              {namesForGroup.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-4">
                  등록된 이름이 없습니다.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {namesForGroup.map((name) => (
                    <Button
                      key={name}
                      variant="outline"
                      disabled={loading}
                      onClick={() => handleLogin(name)}
                      className="h-11 text-sm font-semibold border-amber-300 text-amber-800 hover:bg-amber-600 hover:text-white hover:border-amber-600 transition-colors"
                    >
                      {name}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="text-center">
            <a
              href="/admin/game"
              className="text-xs text-amber-400 hover:text-amber-600 transition-colors"
            >
              진행자 패널
            </a>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
