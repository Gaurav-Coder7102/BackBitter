"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export function JoinRoomShell({ code }: { code: string }) {
  const router = useRouter();
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/rooms/${code}/join`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nickname: nickname.trim() }) });
      const data = await response.json() as { credentials?: { playerId: string; playerSecret: string }; error?: string };
      if (!response.ok || !data.credentials) {
        const messages: Record<string, string> = { room_gone: "This room was wiped. Nothing is kept after an hour.", nickname_taken: "Someone already has that name in this room.", game_in_progress: "This game has already started.", room_full: "This room is full." };
        throw new Error(messages[data.error ?? ""] ?? "Could not join this room.");
      }
      localStorage.setItem(`backbiter:${code}`, JSON.stringify(data.credentials));
      router.push(`/room/${code}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="grain grid min-h-screen place-items-center px-5 py-10 text-[#f5f4ec]"><div className="soft-grid pointer-events-none absolute inset-0 opacity-45" /><div className="panel relative w-full max-w-[440px] rounded-[28px] p-6 sm:p-8"><Link href="/" className="flex items-center gap-2 text-sm text-white/50 hover:text-white"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#d7f36a] font-black text-[#11110f]">b.</span> backbiter</Link><p className="mt-10 text-xs uppercase tracking-[.18em] text-[#ff775c]">You’ve got an invite</p><h1 className="display mt-3 text-5xl">Join the room.</h1><p className="mt-3 text-sm text-white/50">Room code <span className="ml-1 rounded-md bg-white/10 px-2 py-1 font-mono font-bold tracking-[.18em] text-[#d7f36a]">{code}</span></p><form onSubmit={join} className="mt-8 space-y-4"><label className="block"><span className="mb-2 block text-xs text-white/55">What should we call you?</span><input autoFocus autoComplete="nickname" required maxLength={20} value={nickname} onChange={(event) => setNickname(event.target.value)} className="min-h-12 w-full rounded-xl border border-white/10 bg-black/20 px-4" placeholder="Your name" /></label>{error && <p role="alert" className="rounded-lg border border-[#ff775c]/25 bg-[#ff775c]/10 p-3 text-sm text-[#ff9a86]">{error}</p>}<button disabled={busy || !nickname.trim()} className="min-h-12 w-full rounded-xl bg-[#d7f36a] px-4 font-bold text-[#171811] disabled:opacity-50">{busy ? "Joining…" : "Join the room →"}</button></form><p className="mt-5 text-center text-xs text-white/35">Your room is private to the group and disappears in 60 minutes.</p></div></main>;
}
