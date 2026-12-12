"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase/client";

export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState("Finishing sign in…");

  useEffect(() => {
    const run = async () => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        router.replace("/");
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const code = params.get("code");
      const errorDesc = params.get("error_description");

      if (errorDesc) {
        setMessage(errorDesc);
        setTimeout(() => router.replace("/login"), 2000);
        return;
      }

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          setMessage(error.message);
          setTimeout(() => router.replace("/login"), 2000);
          return;
        }
      }

      router.replace("/");
    };

    void run();
  }, [router]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#090b10] px-4 text-slate-200">
      <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
      <p className="text-sm">{message}</p>
    </main>
  );
}
