"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth, ADMIN_EMAIL } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";

export default function AdminLoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    if (!password) return;
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, ADMIN_EMAIL, password);
      router.push("/admin/game");
    } catch (e: unknown) {
      console.error(e);
      const code = (e as { code?: string })?.code;
      if (code === "auth/wrong-password" || code === "auth/invalid-credential") {
        toast.error("비밀번호가 올바르지 않습니다.");
      } else if (code === "auth/user-not-found") {
        toast.error("등록된 계정이 없습니다. Firebase 콘솔에서 계정을 만들어 주세요.");
      } else {
        toast.error("로그인 중 오류가 발생했습니다: " + code);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
      <Card className="w-full max-w-sm shadow-xl">
        <CardHeader className="text-center">
          <CardTitle className="text-xl font-bold text-gray-800">진행자 로그인</CardTitle>
          <p className="text-sm text-gray-500 mt-1">{ADMIN_EMAIL}</p>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pw">비밀번호</Label>
            <Input
              id="pw"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleLogin()}
              placeholder="비밀번호 입력"
              autoFocus
            />
          </div>
          <Button
            onClick={handleLogin}
            disabled={loading || !password}
            className="w-full bg-gray-800 hover:bg-gray-900 text-white"
          >
            {loading ? "로그인 중..." : "로그인"}
          </Button>
          <p className="text-xs text-gray-400 text-center">
            Firebase 콘솔에서 {ADMIN_EMAIL} 계정을 미리 생성해 주세요.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
