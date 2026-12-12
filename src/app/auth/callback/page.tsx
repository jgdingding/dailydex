"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { getSupabaseClient } from "@/lib/supabase/client";

// Module-level promise map deduplicates React StrictMode double-mount while still awaiting the in-flight PKCE exchange (M7 fix)
const exchangePromises = new Map<
  string,
  Promise<{ error: { message: string } | null }>
>();

export default function AuthCallbackPage() {
  const router = useRouter();
  const [message, setMessage] = useState("Finishing sign in…");

  useEffect(() => {
    let redirectTimer: number | null = null;
    let active = true;

    const run = async () => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        router.replace("/");
        return;
      }

      const searchParams = new URLSearchParams(window.location.search);
      const hashParams = new URLSearchParams(
        window.location.hash.replace(/^#/, "")
      );

      const errorDesc =
        searchParams.get("error_description") ||
        hashParams.get("error_description") ||
        searchParams.get("error") ||
        hashParams.get("error");

      if (errorDesc) {
        if (active) setMessage(errorDesc);
        redirectTimer = window.setTimeout(() => router.replace("/login"), 2000);
        return;
      }

      const code = searchParams.get("code");
      const tokenHash = searchParams.get("token_hash");
      const otpType = searchParams.get("type");
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");

      if (code) {
        let promise = exchangePromises.get(code);
        if (!promise) {
          promise = supabase.auth
            .exchangeCodeForSession(code)
            .then(({ error }) => ({
              error: error ? { message: error.message } : null,
            }));
          exchangePromises.set(code, promise);
        }
        const { error } = await promise;
        if (error) {
          if (active) setMessage(error.message);
          redirectTimer = window.setTimeout(
            () => router.replace("/login"),
            2000
          );
          return;
        }
      } else if (tokenHash && otpType) {
        let promise = exchangePromises.get(tokenHash);
        if (!promise) {
          promise = supabase.auth
            .verifyOtp({
              token_hash: tokenHash,
              type: otpType as "magiclink" | "email" | "signup" | "recovery",
            })
            .then(({ error }) => ({
              error: error ? { message: error.message } : null,
            }));
          exchangePromises.set(tokenHash, promise);
        }
        const { error } = await promise;
        if (error) {
          if (active) setMessage(error.message);
          redirectTimer = window.setTimeout(
            () => router.replace("/login"),
            2000
          );
          return;
        }
      } else if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) {
          if (active) setMessage(error.message);
          redirectTimer = window.setTimeout(
            () => router.replace("/login"),
            2000
          );
          return;
        }
      } else {
        // Wait for Supabase client to finish any implicit hash initialization
        await supabase.auth.getSession();
      }

      if (active) router.replace("/");
    };

    void run();

    return () => {
      active = false;
      if (redirectTimer !== null) window.clearTimeout(redirectTimer);
    };
  }, [router]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#090b10] px-4 text-slate-200">
      <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
      <p className="text-sm">{message}</p>
    </main>
  );
}
