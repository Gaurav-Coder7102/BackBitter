"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Mode = "create" | "join";
type RoomOptions = { targetMinutes: 20 | 30; packs: string[]; kindMode: boolean; chatMode: "OFF" | "SMART" | "ALWAYS"; nameAlarm: boolean; roastLevel: "Friendly" | "Medium" | "Savage" };

const defaultOptions: RoomOptions = { targetMinutes: 20, packs: ["friends"], kindMode: true, chatMode: "SMART", nameAlarm: false, roastLevel: "Friendly" };

async function readError(response: Response) {
  const data = await response.json().catch(() => ({})) as { error?: string };
  const messages: Record<string, string> = {
    nickname_taken: "That name is already in this room. Try another.",
    room_gone: "That room has already been wiped.",
    room_full: "That room has reached 30 players.",
    game_in_progress: "This room has already started. Ask the host for a new code.",
    kind_mode: "Try a kinder nickname."
  };
  return messages[data.error ?? ""] ?? "Something went wrong. Give it another try.";
}

export function HomeShell() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("create");
  const [nickname, setNickname] = useState("");
  const [code, setCode] = useState("");
  const [options, setOptions] = useState(defaultOptions);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function togglePack(name: string) {
    setOptions((current) => ({ ...current, packs: current.packs.includes(name) ? current.packs.filter((pack) => pack !== name) : [...current.packs, name] }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "join") {
        router.push(`/join/${code.trim().toUpperCase()}`);
        return;
      }
      const response = await fetch("/api/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nickname: nickname.trim(), options }) });
      if (!response.ok) throw new Error(await readError(response));
      const result = await response.json() as { code: string; credentials: { playerId: string; playerSecret: string } };
      localStorage.setItem(`backbiter:${result.code}`, JSON.stringify(result.credentials));
      router.push(`/room/${result.code}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not connect. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grain min-h-screen overflow-hidden bg-[#11110f] text-[#f5f4ec]">
      <div className="soft-grid pointer-events-none absolute inset-x-0 top-0 h-[690px] opacity-70" />
      <header className="relative z-10 mx-auto flex max-w-[1320px] items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Link href="/" aria-label="Backbiter home" className="flex items-center gap-2.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#d7f36a] text-lg font-black text-[#11110f]">b.</span>
          <span className="text-[17px] font-semibold tracking-[-.04em]">backbiter</span>
        </Link>
        <div className="hidden items-center gap-7 text-sm text-white/55 sm:flex">
          <a href="#how-it-works" className="transition hover:text-white">How it works</a>
          <a href="/privacy" className="transition hover:text-white">Privacy</a>
          <span className="flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-xs text-white/65"><i className="h-1.5 w-1.5 rounded-full bg-[#d7f36a]" />No signup. Just friends.</span>
        </div>
        <a href="#play" className="rounded-full border border-white/15 px-4 py-2 text-sm font-medium transition hover:border-[#d7f36a]/60 hover:text-[#d7f36a]">Play now <span aria-hidden="true">↗</span></a>
      </header>

      <section className="relative z-10 mx-auto grid max-w-[1320px] items-center gap-12 px-5 pb-20 pt-8 sm:px-8 md:pt-12 lg:grid-cols-[1.05fr_.95fr] lg:gap-16 lg:px-12 lg:pb-28">
        <div className="max-w-[680px]">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[.035] px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[.16em] text-white/60">
            <span className="text-[#ff775c]">✳</span> The group chat, in real life
          </div>
          <h1 className="display max-w-[700px] text-[clamp(3.5rem,9vw,7.4rem)] leading-[.89] text-[#f4f1e8]">How well do you <span className="relative inline-block text-[#d7f36a]">read<br className="hidden sm:block" /> the room<span className="absolute -right-9 -top-2 text-[.32em] text-[#ff775c]">✳</span></span>?</h1>
          <p className="mt-7 max-w-[480px] text-base leading-7 text-white/55 sm:text-lg sm:leading-8">A little bit of mind-reading. A lot of “I knew you’d say that.” Get your people together and find out who really gets the group.</p>
          <div className="mt-8 flex flex-wrap items-center gap-5 text-sm text-white/50">
            <span className="flex items-center gap-2"><span className="text-[#d7f36a]">✓</span> Free to play</span>
            <span className="flex items-center gap-2"><span className="text-[#d7f36a]">✓</span> 3–30 players</span>
            <span className="flex items-center gap-2"><span className="text-[#d7f36a]">✓</span> Gone in an hour</span>
          </div>
          <div className="mt-14 hidden max-w-[500px] items-center gap-3 border-t border-white/10 pt-5 lg:flex">
            <div className="flex -space-x-2">
              {["#d7f36a", "#ff775c", "#79d4c7", "#c6a4ff"].map((color, index) => <div key={color} className="grid h-8 w-8 place-items-center rounded-full border-2 border-[#11110f] text-xs font-bold text-[#151511]" style={{ backgroundColor: color }}>{["M", "J", "S", "A"][index]}</div>)}
            </div>
            <p className="text-xs text-white/45">Made for the people who know your order.</p>
            <span className="ml-auto text-[#d7f36a]" aria-hidden="true">✳ ✳ ✳</span>
          </div>
        </div>

        <div id="play" className="relative mx-auto w-full max-w-[520px] scroll-mt-6">
          <div className="float absolute -right-2 -top-7 z-10 hidden rotate-3 rounded-2xl bg-[#ff775c] px-4 py-3 text-sm font-bold text-[#21120f] shadow-xl sm:block">The answers are in…</div>
          <div className="panel relative overflow-hidden rounded-[30px] p-5 sm:p-7">
            <div className="mb-6 flex items-center justify-between">
              <div><p className="text-xs uppercase tracking-[.18em] text-white/40">Your next game night</p><h2 className="mt-1 text-xl font-semibold tracking-[-.04em]">Get the room started</h2></div>
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#d7f36a]/10 text-xl text-[#d7f36a]" aria-hidden="true">↗</span>
            </div>
            <div className="mb-5 grid grid-cols-2 rounded-xl border border-white/10 bg-black/20 p-1" role="tablist" aria-label="Room action">
              <button type="button" role="tab" aria-selected={mode === "create"} onClick={() => { setMode("create"); setError(""); }} className={`min-h-11 rounded-lg text-sm font-semibold transition ${mode === "create" ? "bg-[#d7f36a] text-[#151511]" : "text-white/50 hover:text-white"}`}>Create a room</button>
              <button type="button" role="tab" aria-selected={mode === "join"} onClick={() => { setMode("join"); setError(""); }} className={`min-h-11 rounded-lg text-sm font-semibold transition ${mode === "join" ? "bg-[#d7f36a] text-[#151511]" : "text-white/50 hover:text-white"}`}>Join a room</button>
            </div>
            <form onSubmit={onSubmit} className="space-y-4">
              {mode === "create" ? <>
                <label className="block"><span className="mb-2 block text-xs font-medium text-white/55">Your name in the room</span><input autoComplete="nickname" required maxLength={20} value={nickname} onChange={(event) => setNickname(event.target.value)} placeholder="e.g. Sam" className="min-h-12 w-full rounded-xl border border-white/10 bg-black/20 px-4 text-[15px] placeholder:text-white/25" /></label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block"><span className="mb-2 block text-xs font-medium text-white/55">Game length</span><select value={options.targetMinutes} onChange={(event) => setOptions((value) => ({ ...value, targetMinutes: Number(event.target.value) as 20 | 30 }))} className="min-h-12 w-full rounded-xl border border-white/10 bg-[#191916] px-3 text-sm"><option value={20}>About 20 min</option><option value={30}>About 30 min</option></select></label>
                  <label className="block"><span className="mb-2 block text-xs font-medium text-white/55">Chat</span><select value={options.chatMode} onChange={(event) => setOptions((value) => ({ ...value, chatMode: event.target.value as RoomOptions["chatMode"] }))} className="min-h-12 w-full rounded-xl border border-white/10 bg-[#191916] px-3 text-sm"><option value="SMART">Smart chat</option><option value="ALWAYS">Always on</option><option value="OFF">Off</option></select></label>
                </div>
                <fieldset><legend className="mb-2 text-xs font-medium text-white/55">Question packs</legend><div className="flex flex-wrap gap-2">{["friends", "office", "college", "family"].map((pack) => <button key={pack} type="button" aria-pressed={options.packs.includes(pack)} onClick={() => togglePack(pack)} className={`min-h-10 rounded-full border px-3.5 text-xs capitalize transition ${options.packs.includes(pack) ? "border-[#d7f36a]/50 bg-[#d7f36a]/10 text-[#d7f36a]" : "border-white/10 text-white/45 hover:border-white/25"}`}>{pack}</button>)}</div></fieldset>
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/15 px-3.5 py-3"><div><p className="text-sm font-medium">Kind mode</p><p className="mt-0.5 text-xs text-white/40">Keeps names and questions friendly</p></div><button type="button" role="switch" aria-checked={options.kindMode} onClick={() => setOptions((value) => ({ ...value, kindMode: !value.kindMode }))} className={`relative h-7 w-12 rounded-full transition ${options.kindMode ? "bg-[#d7f36a]" : "bg-white/20"}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-[#181813] transition ${options.kindMode ? "left-6" : "left-1"}`} /></button></div>
                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-black/15 px-3.5 py-3"><input type="checkbox" checked={options.nameAlarm} onChange={(event) => setOptions((value) => ({ ...value, nameAlarm: event.target.checked }))} className="h-4 w-4 accent-[#d7f36a]" /><span><span className="block text-sm font-medium">Name Alarm</span><span className="mt-0.5 block text-xs text-white/40">Add a little friendly suspicion</span></span></label>
                {options.nameAlarm && <label className="block"><span className="mb-2 block text-xs font-medium text-white/55">Roast level</span><select value={options.roastLevel} onChange={(event) => setOptions((value) => ({ ...value, roastLevel: event.target.value as RoomOptions["roastLevel"] }))} className="min-h-12 w-full rounded-xl border border-white/10 bg-[#191916] px-3 text-sm"><option value="Friendly">Friendly</option><option value="Medium">Medium</option><option value="Savage">Savage</option></select></label>}
              </> : <>
                <label className="block"><span className="mb-2 block text-xs font-medium text-white/55">Room code</span><input required minLength={4} maxLength={4} value={code} onChange={(event) => setCode(event.target.value.replace(/[^a-z]/gi, "").toUpperCase())} placeholder="ABCD" className="min-h-14 w-full rounded-xl border border-white/10 bg-black/20 px-4 text-center font-mono text-2xl tracking-[.35em] placeholder:text-white/20" /></label>
                <p className="rounded-xl border border-white/10 bg-black/15 p-3.5 text-sm leading-6 text-white/45">Your host has a four-letter code. Enter it here and we’ll get you into the lobby.</p>
              </>}
              {error && <p role="alert" className="rounded-lg border border-[#ff775c]/25 bg-[#ff775c]/10 px-3 py-2 text-sm text-[#ff9a86]">{error}</p>}
              <button disabled={busy || (mode === "create" ? !nickname.trim() || options.packs.length === 0 : code.length !== 4)} className="group flex min-h-14 w-full items-center justify-between rounded-xl bg-[#d7f36a] px-5 text-[15px] font-bold text-[#181912] transition hover:bg-[#e1fa83] disabled:cursor-not-allowed disabled:opacity-45"><span>{busy ? "One sec…" : mode === "create" ? "Create your room" : "Find my room"}</span><span className="text-xl transition group-hover:translate-x-1" aria-hidden="true">→</span></button>
              <p className="text-center text-[11px] leading-5 text-white/35">No signup. No app. No awkward icebreakers.<br />Room data is wiped after 60 minutes.</p>
            </form>
          </div>
          <div className="absolute -bottom-7 -left-6 hidden rounded-2xl border border-white/10 bg-[#1b1b18] px-4 py-3 shadow-xl md:block"><p className="text-[10px] uppercase tracking-[.14em] text-white/35">Current mood</p><p className="mt-1 text-sm">🤔 <span className="font-medium">Are you sure?</span></p></div>
        </div>
      </section>

      <section id="how-it-works" className="relative z-10 border-t border-white/[.08] bg-[#181815] px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
        <div className="mx-auto max-w-[1320px]">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-[#ff775c]">One room. A few secrets.</p><h2 className="display mt-3 text-4xl leading-none sm:text-5xl">The fun is in the reveal.</h2></div><p className="max-w-[360px] text-sm leading-6 text-white/45">Every round is a tiny test of how well you know your people. No prep required.</p></div>
          <div className="mt-10 grid gap-3 md:grid-cols-3">
            {[{ n: "01", icon: "◉", title: "Answer secretly", text: "Everyone answers the same question from their own phone. No peeking, promise." }, { n: "02", icon: "⌁", title: "Read the room", text: "Guess where the group landed. Trust your instincts, or your group chat history." }, { n: "03", icon: "✳", title: "See who gets you", text: "The answers come out, the points roll in, and the group learns a little too much." }].map((item) => <article key={item.n} className="rounded-2xl border border-white/[.08] bg-white/[.02] p-6 sm:p-7"><div className="flex items-center justify-between"><span className="grid h-10 w-10 place-items-center rounded-xl bg-[#d7f36a]/10 text-lg text-[#d7f36a]">{item.icon}</span><span className="font-mono text-xs text-white/25">{item.n}</span></div><h3 className="mt-8 text-lg font-semibold tracking-[-.03em]">{item.title}</h3><p className="mt-2 text-sm leading-6 text-white/45">{item.text}</p></article>)}
          </div>
          <footer className="mt-12 flex flex-col gap-4 border-t border-white/[.08] pt-5 text-xs text-white/35 sm:flex-row sm:items-center sm:justify-between"><span>© 2026 Backbiter. Made for good company.</span><div className="flex gap-5"><a className="hover:text-white/70" href="/privacy">Privacy</a><a className="hover:text-white/70" href="/terms">Terms</a></div><span className="flex items-center gap-2"><i className="h-1.5 w-1.5 rounded-full bg-[#d7f36a]" />Your room disappears in 60 minutes</span></footer>
        </div>
      </section>
    </main>
  );
}
