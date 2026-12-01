"use client";

import { useState, type FormEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Logo } from "@/components/AppShell";
import { Alert, Button } from "@/components/ui";

export default function LoginPage() {
  const reduce = useReducedMotion();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const next = new URLSearchParams(window.location.search).get("next");
      const res = await fetch("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.detail ?? "Sign-in failed. Please try again.");
        setPassword("");
        setBusy(false);
        return;
      }
      // Full navigation so the new session cookie applies to every request.
      window.location.assign(data.next ?? "/dashboard");
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <div className="on-dark relative isolate flex min-h-screen flex-col bg-ink text-white">
      <div aria-hidden className="grid-bg absolute inset-0 -z-10 mask-[radial-gradient(ellipse_at_center,black_20%,transparent_70%)]" />
      <div aria-hidden className="absolute -left-40 top-10 -z-10 h-[480px] w-[480px] rounded-full bg-maroon/35 blur-[140px]" />
      <div aria-hidden className="absolute -right-24 bottom-0 -z-10 h-[340px] w-[340px] rounded-full bg-gold/10 blur-[120px]" />

      <header className="mx-auto flex h-20 w-full max-w-7xl items-center px-4 sm:px-6">
        <Logo dark />
      </header>

      <main id="main" className="flex flex-1 items-center justify-center px-4 pb-20">
        <motion.div initial={reduce ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="w-full max-w-sm">
          <div className="mb-8 text-center">
            <p className="label text-gold!">Team Delta Y</p>
            <h1 className="mt-3 type-h1">Sign in</h1>
            <p className="mt-2 text-sm text-white/65">This workspace is private. Use the login your team shared with you.</p>
          </div>

          <form onSubmit={submit} noValidate className="space-y-5 rounded-2xl bg-white p-6 text-ink shadow-lift sm:p-7">
            {error && <Alert tone="error">{error}</Alert>}
            <TextInput label="Username" value={username} onChange={setUsername} autoComplete="username" isRequired />
            <TextInput label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" isRequired />
            <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!username || !password} className="w-full">
              Sign in
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-white/45">You&apos;ll stay signed in on this device for 7 days.</p>
        </motion.div>
      </main>
    </div>
  );
}
