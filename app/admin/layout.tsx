"use client";
import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { onAuthStateChanged, User } from "firebase/auth";
import { auth, ADMIN_EMAIL } from "@/lib/firebase";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user: User | null) => {
      const isLoginPage = pathname === "/admin/login";

      if (!user || user.email !== ADMIN_EMAIL) {
        if (!isLoginPage) router.replace("/admin/login");
      } else {
        if (isLoginPage) router.replace("/admin/game");
      }
      setChecking(false);
    });
    return () => unsub();
  }, [router, pathname]);

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-100">
        <p className="text-gray-500 text-sm">확인 중...</p>
      </div>
    );
  }

  return <>{children}</>;
}
