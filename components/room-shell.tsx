"use client";

import { QRCodeSVG } from "qrcode.react";
import Link from "next/link";
import type { TokenRequest } from "ably";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

type Credentials = { playerId: string; playerSecret: string };
type PublicPlayer = { playerId: string; nickname: string; color: string; score: number; joinedAt: number; isHost: boolean; isMe: boolean };
type Question = { id: string; text: string; type: "YES_NO" | "A_B" | "SLIDER"; options?: [string, string]; unit?: string };
type RoomState = {
  code: string; phase: "LOBBY" | "ANSWER" | "GUESS" | "REVEAL" | "BOARD" | "ENDED"; qIndex: number; totalQuestions: number; phaseEndsAt: number | null; expiresAt: number; serverNow: number; host: boolean; noRoast: boolean; players: PublicPlayer[]; activePlayers: number;
  options: { targetMinutes: 20 | 30; packs: string[]; kindMode: boolean; chatMode: string; nameAlarm: boolean; roastLevel: string };
  aliases: Array<{ alias: string; color: string }>;
  questions?: Question[]; question?: Question; counts: { answered: number; guessed: number }; submitted: boolean; myValue?: boolean | number | string | null;
  reveal?: { target: boolean | number | string | Array<boolean | number | string>; answerCount: number; distribution: Record<string, number>; answers: Array<{ alias: string; value: boolean | number | string }>; guesses: Array<{ alias: string; answered: boolean; correct: boolean; points: number }> };
  awards?: Record<string, { nickname: string } | null>; chemistryScore?: number;
};

async function apiMessage(response: Response) {
  const body = await response.json().catch(() => ({})) as { error?: string };
  const text: Record<string, string> = { unauthorized: "Your room key is missing. Rejoin with your name.", room_gone: "This room was wiped. Nothing is kept after an hour.", wrong_phase: "That action is not available right now.", already_submitted: "Your answer is already locked in.", need_more_players: "Invite at least two more people to start.", question_limit: "You have added the maximum of three questions.", kind_mode: "Try rephrasing that to keep it friendly.", phase_not_finished: "The round is still open.", chat_locked: "Chat is locked while answers are secret.", muted: "The host has muted this alias.", disabled: "Name Alarm is not available right now.", invalid_target: "Choose a different alias and person.", already_called: "That alias has already been called out for this person.", not_enough_time: "There is not enough room time for five more questions." };
  return text[body.error ?? ""] ?? "Something went wrong. Please try again.";
}

function displayValue(value: unknown): string | number {
  if (value === true) return "Yes";
  if (value === false) return "No";
  if (typeof value === "number") return Math.round(value);
  return typeof value === "string" ? value : "—";
}

export function RoomShell({ code }: { code: string }) {
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [nickname, setNickname] = useState("");
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState<"connecting" | "connected" | "reconnecting">("connecting");
  const [polling, setPolling] = useState(true);
  const [now, setNow] = useState(0);
  const [serverOffset, setServerOffset] = useState(0);
  const [alarmNotice, setAlarmNotice] = useState(false);
  const [liveNotice, setLiveNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [answerValue, setAnswerValue] = useState<boolean | number | string | null>(null);
  const [questionType, setQuestionType] = useState<Question["type"]>("YES_NO");
  const [questionText, setQuestionText] = useState("");
  const [optionA, setOptionA] = useState("Yes");
  const [optionB, setOptionB] = useState("No");
  const [unit, setUnit] = useState("/ 100");
  const [shareMessage, setShareMessage] = useState("");
  const advanceInFlight = useRef("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = localStorage.getItem(`backbiter:${code}`);
      if (saved) {
        try { setCredentials(JSON.parse(saved) as Credentials); } catch { localStorage.removeItem(`backbiter:${code}`); }
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [code]);

  const authHeaders = useCallback((): Record<string, string> => credentials ? { "x-player-id": credentials.playerId, "x-player-secret": credentials.playerSecret } : {}, [credentials]);

  const refresh = useCallback(async () => {
    if (!credentials) return;
    try {
      const response = await fetch(`/api/rooms/${code}/state`, { headers: authHeaders(), cache: "no-store" });
      if (response.status === 404) { setError("ROOM_WIPED"); setConnection("connected"); return; }
      if (!response.ok) throw new Error(await apiMessage(response));
      const nextState = await response.json() as RoomState;
      setServerOffset(nextState.serverNow - Date.now());
      setState(nextState);
      setError("");
      setConnection("connected");
    } catch (cause) {
      setConnection("reconnecting");
      if (cause instanceof Error && cause.message.includes("room key")) setError(cause.message);
    }
  }, [authHeaders, code, credentials]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (!credentials || error === "ROOM_WIPED" || !polling) return;
    const timer = window.setInterval(() => { void refresh(); }, 3000);
    return () => window.clearInterval(timer);
  }, [credentials, error, polling, refresh]);
  useEffect(() => {
    if (!credentials || polling || error === "ROOM_WIPED") return;
    const timer = window.setInterval(() => { void refresh(); }, 20_000);
    return () => window.clearInterval(timer);
  }, [credentials, error, polling, refresh]);

  useEffect(() => {
    if (!credentials || process.env.NEXT_PUBLIC_ABLY_DISABLED === "1") return;
    let closed = false;
    let client: import("ably").Realtime | null = null;
    let fallbackTimer: number | undefined;
    void import("ably").then(({ default: Ably }) => {
      if (closed) return;
      client = new Ably.Realtime({
        authCallback: (_tokenParams, callback) => {
          void fetch(`/api/ably/token?code=${code}`, { headers: authHeaders(), cache: "no-store" })
            .then(async (response) => {
              const data = await response.json() as { tokenRequest?: unknown; channels?: { room: string; private: string } };
              if (!response.ok || !data.tokenRequest || !data.channels) throw new Error("Realtime authentication failed");
              callback(null, data.tokenRequest as TokenRequest);
              const roomChannel = client?.channels.get(data.channels.room);
              const privateChannel = client?.channels.get(data.channels.private);
              roomChannel?.subscribe(["phase", "players", "counts", "chat", "chat_deleted", "reaction", "accusation", "roast", "tell"], (message) => {
                window.setTimeout(() => { void refresh(); window.dispatchEvent(new Event("backbiter:refresh-chat")); }, 300);
                if (message.name === "roast" && typeof message.data?.text === "string") setLiveNotice(message.data.text);
                if (message.name === "tell" && typeof message.data?.alias === "string") setLiveNotice(`${message.data.alias} gave a tell.`);
                if (message.name === "accusation" && typeof message.data?.accId === "string") {
                  const accId = message.data.accId;
                  window.setTimeout(() => { void fetch(`/api/rooms/${code}/accuse/resolve`, { method: "POST", headers: { ...authHeaders(), "content-type": "application/json" }, body: JSON.stringify({ accId }) }); }, 8500);
                }
                if (message.name && ["roast", "tell"].includes(message.name)) window.setTimeout(() => setLiveNotice(""), 6000);
              });
              privateChannel?.subscribe("alarm", () => {
                setAlarmNotice(true);
                if ("vibrate" in navigator) navigator.vibrate([260, 100, 260]);
              });
            })
            .catch((cause: unknown) => callback(cause instanceof Error ? cause.message : "Realtime authentication failed", null));
        }
      });
      client.connection.on("connected", () => {
        if (fallbackTimer) window.clearTimeout(fallbackTimer);
        setConnection("connected");
        setPolling(false);
      });
      const disconnected = () => {
        setConnection("reconnecting");
        if (fallbackTimer) window.clearTimeout(fallbackTimer);
        fallbackTimer = window.setTimeout(() => setPolling(true), 5000);
      };
      client.connection.on("disconnected", disconnected);
      client.connection.on("suspended", disconnected);
      client.connection.on("failed", () => { disconnected(); setPolling(true); });
    }).catch(() => setPolling(true));
    return () => {
      closed = true;
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
      void client?.close();
    };
  }, [authHeaders, code, credentials, refresh]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  const phaseForInput = state?.phase;
  const questionIndexForInput = state?.qIndex;
  const questionIdForInput = state?.question?.id;
  const questionTypeForInput = state?.question?.type;
  useEffect(() => {
    if (!questionTypeForInput) return;
    const timer = window.setTimeout(() => setAnswerValue(questionTypeForInput === "SLIDER" ? 50 : null), 0);
    return () => window.clearTimeout(timer);
  }, [phaseForInput, questionIndexForInput, questionIdForInput, questionTypeForInput]);

  const sendAdvance = useCallback(async (force = false) => {
    if (!credentials || !state || state.phase === "LOBBY" || state.phase === "ENDED") return;
    const marker = `${state.phase}:${state.qIndex}`;
    if (advanceInFlight.current === marker) return;
    advanceInFlight.current = marker;
    try {
      await fetch(`/api/rooms/${code}/advance`, { method: "POST", headers: { ...authHeaders(), "content-type": "application/json" }, body: JSON.stringify({ expectedPhase: state.phase, expectedQIndex: state.qIndex, force }) });
      await refresh();
    } finally {
      window.setTimeout(() => { if (advanceInFlight.current === marker) advanceInFlight.current = ""; }, 1200);
    }
  }, [authHeaders, code, credentials, refresh, state]);

  useEffect(() => {
    if (!state || !credentials || !["ANSWER", "GUESS", "REVEAL", "BOARD"].includes(state.phase)) return;
    const remaining = state.phaseEndsAt ? state.phaseEndsAt - (now + serverOffset) : Number.POSITIVE_INFINITY;
    const count = state.phase === "ANSWER" ? state.counts.answered : state.counts.guessed;
    const early = (state.phase === "ANSWER" || state.phase === "GUESS") && state.activePlayers > 0 && count >= state.activePlayers;
    if (remaining <= 0 || early) void sendAdvance();
  }, [credentials, now, sendAdvance, serverOffset, state]);

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/rooms/${code}/join`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nickname: nickname.trim() }) });
      if (!response.ok) throw new Error(await apiMessage(response));
      const data = await response.json() as { credentials: Credentials };
      localStorage.setItem(`backbiter:${code}`, JSON.stringify(data.credentials));
      setCredentials(data.credentials);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not join this room."); }
    finally { setBusy(false); }
  }

  async function action(path: string, body?: unknown) {
    if (!credentials) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/rooms/${code}/${path}`, { method: "POST", headers: { ...authHeaders(), "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
      if (!response.ok) throw new Error(await apiMessage(response));
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not complete that action."); }
    finally { setBusy(false); }
  }

  async function addQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const question = questionType === "A_B" ? { type: questionType, text: questionText, options: [optionA, optionB] } : questionType === "SLIDER" ? { type: questionType, text: questionText, unit } : { type: questionType, text: questionText };
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/rooms/${code}/questions`, { method: "POST", headers: { ...authHeaders(), "content-type": "application/json" }, body: JSON.stringify(question) });
      if (!response.ok) throw new Error(await apiMessage(response));
      setQuestionText("");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not add that question."); }
    finally { setBusy(false); }
  }

  async function submitValue(kind: "answer" | "guess") {
    if (!state?.question) return;
    if (answerValue === null) return;
    await action(kind, { qid: state.question.id, value: answerValue });
  }

  async function shareRoom() {
    const url = `${window.location.origin}/join/${code}`;
    try {
      if (navigator.share) await navigator.share({ title: "Join my Backbiter room", text: `Come read the room with us. Code: ${code}`, url });
      else { await navigator.clipboard.writeText(url); setShareMessage("Invite link copied"); }
    } catch { setShareMessage("Invite link is ready to copy"); }
    window.setTimeout(() => setShareMessage(""), 2200);
  }

  async function copyCode() {
    try { await navigator.clipboard.writeText(code); setShareMessage("Room code copied"); }
    catch { setShareMessage(`Room code: ${code}`); }
    window.setTimeout(() => setShareMessage(""), 2200);
  }

  const timeLeft = state?.phaseEndsAt ? Math.max(0, Math.ceil((state.phaseEndsAt - (now + serverOffset)) / 1000)) : 0;
  const roomTimeLeft = state ? Math.max(0, state.expiresAt - Math.floor(now / 1000)) : 0;
  const me = state?.players.find((player) => player.isMe);

  if (error === "ROOM_WIPED") return <WipedScreen />;

  if (!credentials) return <main className="grain grid min-h-screen place-items-center px-5 py-10 text-[#f5f4ec]"><div className="soft-grid pointer-events-none absolute inset-0 opacity-45" /><div className="panel relative w-full max-w-[440px] rounded-[28px] p-6 sm:p-8"><Link href="/" className="flex items-center gap-2 text-sm text-white/50"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#d7f36a] font-black text-[#11110f]">b.</span> backbiter</Link><p className="mt-10 text-xs uppercase tracking-[.18em] text-[#ff775c]">Room {code}</p><h1 className="display mt-3 text-5xl">Back in?</h1><p className="mt-3 text-sm text-white/50">Enter your room name to join. If you already played here, use the same name to make a fresh player seat.</p><form onSubmit={join} className="mt-7 space-y-4"><label className="block"><span className="mb-2 block text-xs text-white/55">Your name</span><input required maxLength={20} value={nickname} onChange={(event) => setNickname(event.target.value)} className="min-h-12 w-full rounded-xl border border-white/10 bg-black/20 px-4" placeholder="e.g. Sam" /></label>{error && <p role="alert" className="text-sm text-[#ff9a86]">{error}</p>}<button disabled={busy || !nickname.trim()} className="min-h-12 w-full rounded-xl bg-[#d7f36a] px-4 font-bold text-[#171811] disabled:opacity-50">{busy ? "Joining…" : "Join room →"}</button></form></div></main>;

  return <main className="min-h-screen bg-[#11110f] px-4 pb-10 pt-4 text-[#f5f4ec] sm:px-6 sm:pt-6">
    <div className="mx-auto max-w-[1050px]">
      <header className="flex items-center justify-between border-b border-white/[.08] pb-4"><Link href="/" className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#d7f36a] font-black text-[#11110f]">b.</span><span className="text-sm font-semibold tracking-[-.03em]">backbiter</span></Link><div className="flex items-center gap-3 text-xs text-white/45"><span className="hidden sm:inline">{me?.nickname}</span><span className={`h-2 w-2 rounded-full ${connection === "connected" ? "bg-[#d7f36a]" : "bg-[#ffb855]"}`} /><span>{connection === "connected" ? "Connected" : connection === "connecting" ? "Connecting" : "Reconnecting"}</span></div></header>
      {state && roomTimeLeft <= 300 && roomTimeLeft > 0 && <div className="mt-4 rounded-xl border border-[#ffc768]/20 bg-[#ffc768]/[.08] px-4 py-3 text-sm text-[#ffd58e]">This room will be wiped in {roomTimeLeft <= 60 ? "less than a minute" : `${Math.ceil(roomTimeLeft / 60)} minutes`}.</div>}
      {error && error !== "ROOM_WIPED" && <div role="alert" className="mt-4 rounded-xl border border-[#ff775c]/25 bg-[#ff775c]/[.08] px-4 py-3 text-sm text-[#ff9a86]">{error}</div>}
      {liveNotice && <div role="status" className="mt-4 rounded-xl border border-[#d7f36a]/20 bg-[#d7f36a]/[.08] px-4 py-3 text-sm text-[#e8f6b8]">{liveNotice}</div>}
      {state ? <>
        {state.phase === "LOBBY" ? <Lobby state={state} code={code} questionType={questionType} setQuestionType={setQuestionType} questionText={questionText} setQuestionText={setQuestionText} optionA={optionA} setOptionA={setOptionA} optionB={optionB} setOptionB={setOptionB} unit={unit} setUnit={setUnit} busy={busy} addQuestion={addQuestion} onStart={() => void action("start")} onDelete={(qid) => void fetch(`/api/rooms/${code}/questions/${qid}`, { method: "DELETE", headers: authHeaders() }).then(refresh)} onCopy={copyCode} onShare={shareRoom} shareMessage={shareMessage} /> : <Game state={state} timeLeft={timeLeft} answerValue={answerValue} setAnswerValue={setAnswerValue} busy={busy} onSubmit={(kind) => void submitValue(kind)} onAdvance={() => void sendAdvance(true)} onRematch={() => void action("rematch")} />}
        {state.options.chatMode !== "OFF" && <ChatPanel code={code} state={state} authHeaders={authHeaders} />}
      </> : <div className="panel mt-8 animate-pulse rounded-2xl p-6 text-sm text-white/40">Opening your room…</div>}
      {shareMessage && <div role="status" className="fixed bottom-5 left-1/2 z-20 -translate-x-1/2 rounded-full bg-[#d7f36a] px-4 py-2 text-sm font-semibold text-[#171811] shadow-xl">{shareMessage}</div>}
    </div>
    {alarmNotice && <div role="alertdialog" aria-modal="true" aria-label="Name Alarm" className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-5"><div className="w-full max-w-sm rounded-[28px] border border-[#ff775c]/40 bg-[#211713] p-7 text-center shadow-2xl"><span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#ff775c]/15 text-3xl text-[#ff775c]">♢</span><p className="mt-5 text-xs font-bold uppercase tracking-[.18em] text-[#ff775c]">Name alarm</p><h2 className="display mt-2 text-4xl">Your name was just called.</h2><p className="mt-3 text-sm text-white/55">Stay calm. The room is watching.</p><button autoFocus onClick={() => setAlarmNotice(false)} className="mt-6 min-h-12 w-full rounded-xl bg-[#ff775c] font-bold text-[#21120f]">I’m calm (ish)</button></div></div>}
  </main>;
}

function Lobby({ state, code, questionType, setQuestionType, questionText, setQuestionText, optionA, setOptionA, optionB, setOptionB, unit, setUnit, busy, addQuestion, onStart, onDelete, onCopy, onShare, shareMessage }: {
  state: RoomState; code: string; questionType: Question["type"]; setQuestionType: (type: Question["type"]) => void; questionText: string; setQuestionText: (text: string) => void; optionA: string; setOptionA: (text: string) => void; optionB: string; setOptionB: (text: string) => void; unit: string; setUnit: (text: string) => void; busy: boolean; addQuestion: (event: FormEvent<HTMLFormElement>) => void; onStart: () => void; onDelete: (qid: string) => void; onCopy: () => void; onShare: () => void; shareMessage: string;
}) {
  const host = state.host;
  const questions = state.questions ?? [];
  return <section className="mt-6 grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
    <div className="space-y-5">
      <div className="panel overflow-hidden rounded-[24px] p-5 sm:p-7"><div className="flex items-start justify-between"><div><p className="text-xs uppercase tracking-[.16em] text-[#ff775c]">Lobby is open</p><h1 className="display mt-2 text-5xl sm:text-6xl">Read the room.</h1><p className="mt-3 max-w-[430px] text-sm leading-6 text-white/45">Get everyone in. Add a question to the hat. When the room is ready, let’s see who knows who.</p></div><span className="hidden text-4xl text-[#d7f36a] sm:block" aria-hidden="true">✳</span></div>
        <div className="mt-6 flex flex-wrap items-center gap-3"><button onClick={onCopy} className="min-h-14 rounded-xl border border-white/10 bg-black/20 px-4 text-left transition hover:border-[#d7f36a]/40"><span className="block text-[10px] uppercase tracking-[.15em] text-white/35">Room code</span><span className="font-mono text-2xl font-bold tracking-[.3em] text-[#d7f36a]">{code}</span></button><button onClick={onShare} className="min-h-14 flex-1 rounded-xl bg-[#d7f36a] px-4 text-sm font-bold text-[#161810] transition hover:bg-[#e1fa83] sm:flex-none">Invite your people <span aria-hidden="true">↗</span></button>{shareMessage && <span className="text-xs text-[#d7f36a]">{shareMessage}</span>}</div>
        <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-white/[.08] pt-5"><span className="mr-1 text-xs text-white/40">In the room</span>{state.players.map((player) => <span key={`${player.nickname}-${player.joinedAt}`} className="flex min-h-9 items-center gap-2 rounded-full border border-white/10 bg-white/[.035] px-3 text-xs"><i className="h-2 w-2 rounded-full" style={{ backgroundColor: player.color }} />{player.nickname}{player.isHost && <span className="text-[#d7f36a]">★</span>}</span>)}<span className="text-xs text-white/35">{state.players.length}/30</span></div>
      </div>
      {host ? <div className="panel rounded-[24px] p-5 sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-xs uppercase tracking-[.15em] text-white/35">Host controls</p><h2 className="mt-1 text-lg font-semibold">Start when you’re ready</h2></div><span className="rounded-full bg-[#d7f36a]/10 px-3 py-1 text-xs text-[#d7f36a]">{state.players.length < 3 ? `${3 - state.players.length} more to play` : "Ready to go"}</span></div><p className="mt-2 text-sm leading-6 text-white/45">Everyone answers secretly, then guesses how the group answered. About {state.options.targetMinutes} minutes.</p><button onClick={onStart} disabled={state.players.length < 3 || busy} className="mt-5 min-h-12 w-full rounded-xl bg-[#d7f36a] px-4 font-bold text-[#171811] transition hover:bg-[#e1fa83] disabled:cursor-not-allowed disabled:opacity-40">{busy ? "Starting…" : "Start the game →"}</button></div> : <div className="panel rounded-[24px] p-6"><p className="text-xs uppercase tracking-[.15em] text-white/35">Waiting for the host</p><p className="mt-2 text-sm leading-6 text-white/50">You’re in. Toss a question into the hat while the others arrive.</p></div>}
    </div>
    <div className="space-y-5">
      <div className="panel rounded-[24px] p-5 sm:p-6"><div className="flex items-center justify-between"><div><p className="text-xs uppercase tracking-[.15em] text-white/35">The question hat</p><h2 className="mt-1 text-lg font-semibold">Add a question</h2></div><span className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-white/45">{questions.length} in</span></div><form className="mt-4 space-y-3" onSubmit={addQuestion}><label className="block"><span className="sr-only">Question type</span><select value={questionType} onChange={(event) => setQuestionType(event.target.value as Question["type"])} className="min-h-11 w-full rounded-xl border border-white/10 bg-[#171714] px-3 text-sm"><option value="YES_NO">Yes or no</option><option value="A_B">Pick A or B</option><option value="SLIDER">Slider, 0 to 100</option></select></label><label className="block"><span className="sr-only">Question text</span><textarea value={questionText} onChange={(event) => setQuestionText(event.target.value)} required maxLength={140} rows={2} placeholder="What would you ask the group?" className="w-full resize-none rounded-xl border border-white/10 bg-black/20 px-3.5 py-3 text-sm placeholder:text-white/25" /></label>{questionType === "A_B" && <div className="grid grid-cols-2 gap-2"><input aria-label="Option A" value={optionA} onChange={(event) => setOptionA(event.target.value)} maxLength={40} className="min-h-10 rounded-lg border border-white/10 bg-black/20 px-3 text-sm" /><input aria-label="Option B" value={optionB} onChange={(event) => setOptionB(event.target.value)} maxLength={40} className="min-h-10 rounded-lg border border-white/10 bg-black/20 px-3 text-sm" /></div>}{questionType === "SLIDER" && <input aria-label="Slider unit" value={unit} onChange={(event) => setUnit(event.target.value)} maxLength={24} className="min-h-10 w-full rounded-lg border border-white/10 bg-black/20 px-3 text-sm" />}<button disabled={busy || !questionText.trim() || questions.length >= 30} className="min-h-11 w-full rounded-xl border border-white/15 text-sm font-semibold transition hover:border-[#d7f36a]/50 hover:text-[#d7f36a] disabled:opacity-40">Add to the hat <span aria-hidden="true">+</span></button></form><p className="mt-3 text-center text-[11px] text-white/35">3 questions per player · no names attached · 140 characters max</p></div>
      <div className="panel flex items-center gap-4 rounded-[24px] p-4 sm:p-5"><div className="rounded-xl bg-white p-2"><QRCodeSVG value={`${typeof window !== "undefined" ? window.location.origin : "https://backbiter.vercel.app"}/join/${code}`} size={76} level="M" /></div><div><p className="text-sm font-semibold">Scan to join</p><p className="mt-1 text-xs leading-5 text-white/45">Point a phone camera here.<br />No app download needed.</p></div><button onClick={onShare} aria-label="Share invite link" className="ml-auto grid h-10 w-10 place-items-center rounded-full border border-white/10 text-lg text-[#d7f36a] hover:bg-white/[.05]">↗</button></div>
      <div className="panel rounded-[24px] p-5"><p className="text-xs uppercase tracking-[.15em] text-white/35">Questions in the hat</p>{questions.length ? <ul className="mt-3 space-y-2">{questions.map((question) => <li key={question.id} className="flex items-start justify-between gap-3 rounded-xl bg-black/15 p-3"><div><span className="text-[10px] uppercase tracking-[.1em] text-[#d7f36a]/75">{question.type.replace("_", " ")}</span><p className="mt-1 text-sm leading-5 text-white/75">{question.text}</p></div>{host && <button onClick={() => onDelete(question.id)} aria-label="Delete question" className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white/30 hover:bg-[#ff775c]/10 hover:text-[#ff9a86]">×</button>}</li>)}</ul> : <p className="mt-3 rounded-xl border border-dashed border-white/10 p-4 text-center text-sm text-white/35">The hat is empty. Start with a question of your own.</p>}</div>
    </div>
  </section>;
}

function Game({ state, timeLeft, answerValue, setAnswerValue, busy, onSubmit, onAdvance, onRematch }: { state: RoomState; timeLeft: number; answerValue: boolean | number | string | null; setAnswerValue: (value: boolean | number | string) => void; busy: boolean; onSubmit: (kind: "answer" | "guess") => void; onAdvance: () => void; onRematch: () => void }) {
  const question = state.question;
  const isInputPhase = state.phase === "ANSWER" || state.phase === "GUESS";
  const prompt = state.phase === "ANSWER" ? "Your answer is secret" : state.phase === "GUESS" ? "What will the group say?" : state.phase === "REVEAL" ? "Here’s how the room answered" : state.phase === "BOARD" ? "The room is taking shape" : "That’s a wrap";
  const counts = state.phase === "GUESS" ? state.counts.guessed : state.counts.answered;
  const targetCount = state.activePlayers;
  const progress = state.phaseEndsAt ? Math.max(0, Math.min(100, (timeLeft / (state.phase === "ANSWER" ? 20 : state.phase === "GUESS" ? 15 : state.phase === "BOARD" ? 8 : 40)) * 100)) : 0;
  const sortedPlayers = [...state.players].sort((a, b) => b.score - a.score);
  const currentPlayer = state.players.find((player) => player.isMe);

  return <section className="mx-auto mt-6 max-w-[760px]">
    <div className="mb-4 flex items-center justify-between"><div><p className="text-xs uppercase tracking-[.16em] text-[#ff775c]">{state.phase === "ENDED" ? "Game complete" : `Question ${Math.min(state.qIndex + 1, state.totalQuestions)} of ${state.totalQuestions}`}</p><h1 className="mt-1 text-lg font-semibold">{prompt}</h1></div><div className="text-right"><span className="block font-mono text-2xl font-semibold tabular-nums">{state.phase === "ENDED" ? "✓" : `${timeLeft}s`}</span><span className="text-[10px] text-white/35">{state.phase === "ANSWER" || state.phase === "GUESS" ? `${counts}/${targetCount} in` : "round timer"}</span></div></div>
    {state.phase !== "ENDED" && <div className="mb-5 h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[#d7f36a] transition-[width] duration-300" style={{ width: `${progress}%` }} /></div>}
    <div className="panel rounded-[26px] p-5 sm:p-8">
      {question && <><div className="mb-6 flex items-center gap-2"><span className="rounded-full bg-[#d7f36a]/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[.12em] text-[#d7f36a]">{state.phase === "GUESS" ? "Predict the group" : question.type.replace("_", " ")}</span>{question.type === "SLIDER" && <span className="text-xs text-white/40">{question.unit}</span>}</div><h2 className="display max-w-[620px] text-3xl leading-[1.08] sm:text-5xl">{question.text}</h2></>}
      {isInputPhase && question !== undefined && <div className="mt-8">{state.submitted ? <div role="status" className="rounded-2xl border border-[#d7f36a]/20 bg-[#d7f36a]/[.07] p-5"><p className="font-semibold text-[#d7f36a]">Locked in ✓</p><p className="mt-1 text-sm text-white/50">Your {state.phase === "ANSWER" ? "answer" : "guess"} is saved. Waiting for the room…</p>{state.phase === "GUESS" && <p className="mt-3 text-sm text-white/70">Your answer was <strong>{displayValue(state.myValue)}</strong>.</p>}</div> : <>
        {question.type === "YES_NO" && <div className="grid grid-cols-2 gap-3"><Choice value={true} selected={answerValue === true} onClick={() => setAnswerValue(true)} label="Yes" color="lime" /><Choice value={false} selected={answerValue === false} onClick={() => setAnswerValue(false)} label="No" color="coral" /></div>}
        {question.type === "A_B" && (
          <div className="grid gap-3 sm:grid-cols-2">
            {question.options?.map((option, index) => (
              <Choice key={option} value={option} selected={answerValue === option} onClick={() => setAnswerValue(option)} label={option} color={index === 0 ? "lime" : "coral"} />
            ))}
          </div>
        )}
        {question.type === "SLIDER" && <div className="rounded-2xl border border-white/10 bg-black/15 p-5"><div className="flex items-end justify-between"><span className="text-xs text-white/40">0</span><span className="font-mono text-4xl text-[#d7f36a]">{typeof answerValue === "number" ? answerValue : 50}</span><span className="text-xs text-white/40">100</span></div><input aria-label="Choose a value from 0 to 100" type="range" min="0" max="100" value={typeof answerValue === "number" ? answerValue : 50} onChange={(event) => setAnswerValue(Number(event.target.value))} className="mt-5 h-2 w-full cursor-pointer accent-[#d7f36a]" /></div>}
        <button disabled={busy || answerValue === null} onClick={() => onSubmit(state.phase === "ANSWER" ? "answer" : "guess")} className="mt-4 min-h-12 w-full rounded-xl bg-[#d7f36a] px-4 font-bold text-[#171811] transition hover:bg-[#e1fa83] disabled:opacity-40">{busy ? "Saving…" : state.phase === "ANSWER" ? "Lock my answer" : "Lock my guess"} <span aria-hidden="true">→</span></button>
      </>}</div>}
      {state.phase === "REVEAL" && state.reveal !== undefined && <div className="mt-7"><div className="rounded-2xl bg-[#d7f36a] p-5 text-[#171811]"><p className="text-xs font-bold uppercase tracking-[.12em] opacity-60">The room landed on</p><p className="display mt-1 text-4xl">{Array.isArray(state.reveal.target) ? state.reveal.target.map(displayValue).join(" & ") : displayValue(state.reveal.target)}</p><p className="mt-1 text-sm opacity-60">{state.reveal.answerCount} answers in</p></div><div className="mt-5 space-y-2">{state.reveal.guesses.slice().sort((a, b) => b.points - a.points).map((guess) => <div key={guess.alias} className="flex items-center justify-between rounded-xl border border-white/[.08] bg-black/15 px-4 py-3"><span className="text-sm"><span className="mr-2">{guess.correct ? "✓" : "·"}</span>{guess.alias}</span><span className="font-mono text-sm text-[#d7f36a]">+{guess.points}</span></div>)}</div></div>}
      {(state.phase === "BOARD" || state.phase === "ENDED") && <div className="mt-7"><div className="space-y-2">{sortedPlayers.map((player, index) => <div key={player.nickname} className={`flex items-center gap-3 rounded-xl px-4 py-3 ${player.isMe ? "bg-[#d7f36a]/10" : "bg-black/15"}`}><span className="w-7 font-mono text-xs text-white/35">{String(index + 1).padStart(2, "0")}</span><i className="h-2.5 w-2.5 rounded-full" style={{ background: player.color }} /><span className="flex-1 text-sm">{player.nickname}{player.isMe && <span className="ml-2 text-[10px] text-[#d7f36a]">YOU</span>}</span><span className="font-mono text-sm text-[#d7f36a]">{player.score}</span></div>)}</div>{state.phase === "ENDED" && <><div className="mt-5 rounded-xl border border-white/10 p-4"><p className="text-xs uppercase tracking-[.12em] text-white/40">Room chemistry</p><p className="display mt-1 text-3xl">{state.chemistryScore ?? 0}%</p><p className="mt-1 text-xs text-white/35">group guess accuracy</p></div>{state.awards !== undefined && <div className="mt-4 grid gap-2 sm:grid-cols-2">{Object.entries(state.awards).filter((entry): entry is [string, { nickname: string }] => entry[1] !== null).map(([name, winner]) => <div key={name} className="rounded-xl border border-[#d7f36a]/15 bg-[#d7f36a]/[.04] p-3"><p className="text-[10px] uppercase tracking-[.12em] text-white/35">{name.replace(/[A-Z]/g, (letter) => ` ${letter}`).trim()}</p><p className="mt-1 text-sm font-semibold">{winner.nickname}</p></div>)}</div>}</>}</div>}
      {state.phase === "ENDED" && <div className="mt-6 rounded-2xl border border-[#d7f36a]/20 bg-[#d7f36a]/[.06] p-5"><p className="text-sm font-semibold text-[#d7f36a]">Thanks for playing.</p><p className="mt-1 text-sm leading-6 text-white/50">Your room, questions and scores will be wiped when the hour is up.</p></div>}
      {state.phase === "ENDED" && state.host && <button disabled={busy} onClick={onRematch} className="mt-4 min-h-12 w-full rounded-xl bg-[#d7f36a] px-4 font-bold text-[#171811] disabled:opacity-45">Play 5 more →</button>}
    </div>
    {(state.phase === "REVEAL" || state.phase === "BOARD" || state.phase === "ANSWER" || state.phase === "GUESS") && currentPlayer?.isHost && <button onClick={onAdvance} className="mt-4 min-h-11 rounded-xl border border-white/10 px-4 text-xs text-white/45 transition hover:border-white/25 hover:text-white">Skip this phase</button>}
  </section>;
}

function Choice({ selected, onClick, label, color }: { value: boolean | string; selected: boolean; onClick: () => void; label: string; color: "lime" | "coral" }) {
  return <button onClick={onClick} aria-pressed={selected} className={`min-h-[84px] rounded-2xl border px-4 text-lg font-semibold transition ${selected ? color === "lime" ? "border-[#d7f36a] bg-[#d7f36a]/10 text-[#d7f36a]" : "border-[#ff775c] bg-[#ff775c]/10 text-[#ff9a86]" : "border-white/10 bg-black/15 text-white/65 hover:border-white/25 hover:text-white"}`}>{label}<span className="ml-2 text-xs opacity-50">{selected ? "✓" : ""}</span></button>;
}

function WipedScreen() {
  return <main className="grain grid min-h-screen place-items-center px-5 text-[#f5f4ec]"><div className="soft-grid pointer-events-none absolute inset-0 opacity-45" /><div className="panel relative max-w-md rounded-[28px] p-8 text-center"><span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#d7f36a]/10 text-2xl text-[#d7f36a]">✳</span><h1 className="display mt-6 text-5xl">Room wiped.</h1><p className="mt-3 text-sm leading-6 text-white/50">This room was wiped. Nothing is kept. Start a new one whenever your people are ready.</p><Link href="/" className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-[#d7f36a] px-5 font-bold text-[#171811]">Start a new room →</Link></div></main>;
}

type ChatMessageView = { id: string; alias: string; color: string; text: string; ts: number; replyTo?: string; reactions: Record<string, number>; hidden?: boolean };

function ChatPanel({ code, state, authHeaders }: { code: string; state: RoomState; authHeaders: () => Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [hideChat, setHideChat] = useState(false);
  const [messages, setMessages] = useState<ChatMessageView[]>([]);
  const [reported, setReported] = useState<ChatMessageView[]>([]);
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<string | undefined>();
  const [toast, setToast] = useState("");
  const [calloutOpen, setCalloutOpen] = useState(false);
  const [alias, setAlias] = useState(state.aliases[0]?.alias ?? "");
  const [targetId, setTargetId] = useState(state.players.find((player) => !player.isMe)?.playerId ?? "");
  const [noRoast, setNoRoast] = useState(state.noRoast);
  const [busy, setBusy] = useState(false);
  const locked = state.options.chatMode === "OFF" || (state.options.chatMode === "SMART" && ["ANSWER", "GUESS"].includes(state.phase));

  const loadMessages = useCallback(async () => {
    try {
      const response = await fetch(`/api/rooms/${code}/chat`, { headers: authHeaders(), cache: "no-store" });
      if (!response.ok) return;
      const result = await response.json() as { messages: ChatMessageView[]; reported?: ChatMessageView[] };
      setMessages(result.messages);
      setReported(result.reported ?? []);
    } catch { /* polling resumes on the next refresh */ }
  }, [authHeaders, code]);

  useEffect(() => {
    const initial = window.setTimeout(() => { void loadMessages(); }, 0);
    const timer = window.setInterval(() => { void loadMessages(); }, open ? 2500 : 5000);
    const event = () => { void loadMessages(); };
    window.addEventListener("backbiter:refresh-chat", event);
    return () => { window.clearTimeout(initial); window.clearInterval(timer); window.removeEventListener("backbiter:refresh-chat", event); };
  }, [loadMessages, open]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !text.trim()) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/rooms/${code}/chat`, { method: "POST", headers: { ...authHeaders(), "content-type": "application/json" }, body: JSON.stringify({ text: text.trim(), replyTo }) });
      if (!response.ok) throw new Error(await apiMessage(response));
      setText(""); setReplyTo(undefined); await loadMessages();
    } catch (cause) { setToast(cause instanceof Error ? cause.message : "Could not send message."); window.setTimeout(() => setToast(""), 2500); }
    finally { setBusy(false); }
  }

  async function post(path: string, body: unknown) {
    const response = await fetch(`/api/rooms/${code}/${path}`, { method: "POST", headers: { ...authHeaders(), "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(await apiMessage(response));
    const result: unknown = await response.json().catch(() => ({}));
    await loadMessages();
    return result;
  }

  async function report(id: string) {
    try { const response = await fetch(`/api/rooms/${code}/chat/report`, { method: "POST", headers: { ...authHeaders(), "content-type": "application/json" }, body: JSON.stringify({ id }) }); if (!response.ok) throw new Error(); setToast("Thanks for looking out for the room."); await loadMessages(); }
    catch { setToast("Could not report that message."); }
    window.setTimeout(() => setToast(""), 2400);
  }

  async function deleteMessage(id: string) {
    try { const response = await fetch(`/api/rooms/${code}/chat/${id}`, { method: "DELETE", headers: authHeaders() }); if (!response.ok) throw new Error(); await loadMessages(); }
    catch { setToast("Could not delete that message."); window.setTimeout(() => setToast(""), 2400); }
  }

  async function addToHat(id: string) {
    try { await post(`chat/${id}/hat`, {}); setToast("Added to the question hat."); }
    catch (cause) { setToast(cause instanceof Error ? cause.message : "Could not add that question."); }
    window.setTimeout(() => setToast(""), 2400);
  }

  async function changeNoRoast(enabled: boolean) {
    setNoRoast(enabled);
    try { await post("no-roast", { enabled }); }
    catch { setNoRoast(!enabled); setToast("Could not update your roast setting."); window.setTimeout(() => setToast(""), 2400); }
  }

  async function callOut(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true);
    try {
      const result = await post("accuse", { alias, guessedPlayerId: targetId }) as { accId?: string };
      if (result.accId) window.setTimeout(() => { void post("accuse/resolve", { accId: result.accId }).catch(() => undefined); }, 8500);
      setCalloutOpen(false); setToast("Callout made. The room has eight seconds to wonder.");
    } catch (cause) { setToast(cause instanceof Error ? cause.message : "Could not make that callout."); }
    finally { setBusy(false); window.setTimeout(() => setToast(""), 3500); }
  }

  if (hideChat) return <button onClick={() => setHideChat(false)} className="fixed bottom-4 right-4 z-30 min-h-12 rounded-full border border-white/15 bg-[#1b1b18] px-4 text-sm font-semibold shadow-xl">Show chat</button>;
  return <>
    <button onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={open ? "Close room chat" : "Open room chat"} className="fixed bottom-4 right-4 z-30 flex min-h-12 items-center gap-2 rounded-full bg-[#d7f36a] px-5 text-sm font-bold text-[#171811] shadow-xl transition hover:bg-[#e1fa83]"><span aria-hidden="true">◌</span> {open ? "Close chat" : "Room chat"}</button>
    {open && <section aria-label="Anonymous room chat" className="fixed inset-x-2 bottom-[76px] z-30 flex h-[min(72vh,700px)] flex-col overflow-hidden rounded-[24px] border border-white/10 bg-[#191916] shadow-2xl sm:inset-x-auto sm:right-4 sm:w-[410px]">
      <header className="flex items-center justify-between border-b border-white/[.08] px-4 py-3"><div><h2 className="text-sm font-semibold">Room chat</h2><p className="text-[10px] text-white/35">You appear as a random alias</p></div><div className="flex items-center gap-2"><button onClick={() => void changeNoRoast(!noRoast)} aria-pressed={noRoast} className={`min-h-9 rounded-lg px-2 text-[10px] ${noRoast ? "bg-[#d7f36a]/10 text-[#d7f36a]" : "text-white/40"}`}>No roasts {noRoast ? "on" : "off"}</button><button onClick={() => setHideChat(true)} aria-label="Hide chat for me" className="grid h-9 w-9 place-items-center rounded-lg text-white/45 hover:bg-white/[.05]">⌁</button><button onClick={() => setOpen(false)} aria-label="Close chat" className="grid h-9 w-9 place-items-center rounded-lg text-white/45 hover:bg-white/[.05]">×</button></div></header>
      {state.options.nameAlarm && <div className="flex items-center justify-between border-b border-white/[.06] px-4 py-2"><span className="text-xs text-white/45">Want to test your instincts?</span><button disabled={locked || state.aliases.length === 0} onClick={() => setCalloutOpen(true)} className="min-h-9 rounded-lg border border-[#ff775c]/25 px-3 text-xs font-semibold text-[#ff9a86] disabled:opacity-40">Call out a player</button></div>}
      {locked && <p role="status" className="border-b border-white/[.06] bg-white/[.025] px-4 py-2 text-center text-xs text-white/45">Chat is locked while answers are secret.</p>}
      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3" aria-live="polite">{messages.length ? messages.map((message) => {
        const reply = message.replyTo ? messages.find((candidate) => candidate.id === message.replyTo) : undefined;
        return <article key={message.id} className="rounded-xl bg-black/20 p-3"><div className="flex items-center justify-between"><span className="flex items-center gap-2 text-[11px] font-semibold" style={{ color: message.color }}><i className="h-2 w-2 rounded-full" style={{ backgroundColor: message.color }} />{message.alias}</span><span className="text-[9px] text-white/25">{new Date(message.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></div>{reply && <p className="mt-2 border-l-2 border-white/15 pl-2 text-[10px] text-white/35">↳ {reply.alias}: {reply.text}</p>}<p className="mt-1.5 break-words text-sm leading-5 text-white/80">{message.text}</p><div className="mt-2 flex flex-wrap items-center gap-1.5"><button onClick={() => setReplyTo(message.id)} className="min-h-8 rounded-full border border-white/[.08] px-2.5 text-[10px] text-white/35">Reply</button>{["💛", "😂", "😮", "👀", "🔥", "👏"].map((emoji) => <button key={emoji} onClick={() => void post("chat/react", { id: message.id, emoji }).catch(() => undefined)} aria-label={`React ${emoji}`} className="min-h-8 rounded-full border border-white/[.08] px-2 text-[11px] hover:border-white/25">{emoji}{message.reactions[emoji] ? ` ${message.reactions[emoji]}` : ""}</button>)}<button onClick={() => void addToHat(message.id)} className="min-h-8 rounded-full border border-white/[.08] px-2.5 text-[10px] text-white/35">Add to hat</button><button onClick={() => void report(message.id)} className="min-h-8 rounded-full px-2 text-[10px] text-white/25 hover:text-[#ff9a86]">Report</button>{state.host && <><button onClick={() => void deleteMessage(message.id)} className="min-h-8 rounded-full px-2 text-[10px] text-white/25 hover:text-[#ff9a86]">Delete</button><button onClick={() => void post("chat/mute", { alias: message.alias }).catch(() => undefined)} className="min-h-8 rounded-full px-2 text-[10px] text-white/25 hover:text-[#ff9a86]">Mute</button></>}</div></article>;
      }) : <div className="grid h-full place-items-center text-center"><div><span className="text-3xl text-[#d7f36a]">◌</span><p className="mt-2 text-sm text-white/50">The room is quiet.</p><p className="mt-1 text-xs text-white/30">Break the ice with a good question.</p></div></div>}</div>
      {state.host && reported.length > 0 && <div className="max-h-40 overflow-y-auto border-t border-[#ff775c]/15 bg-[#ff775c]/[.04] p-3"><p className="mb-2 text-[10px] font-semibold uppercase tracking-[.12em] text-[#ff9a86]">Reported · review</p>{reported.map((message) => <div key={message.id} className="mb-2 rounded-lg bg-black/20 p-2"><p className="text-xs leading-5 text-white/70">{message.alias}: {message.text}</p><div className="mt-2 flex gap-2"><button onClick={() => void post("chat/review", { id: message.id, keep: true }).catch(() => undefined)} className="min-h-8 rounded-full border border-white/10 px-3 text-[10px] text-white/60">Restore</button><button onClick={() => void post("chat/review", { id: message.id, keep: false }).catch(() => undefined)} className="min-h-8 rounded-full border border-[#ff775c]/20 px-3 text-[10px] text-[#ff9a86]">Delete</button></div></div>)}</div>}
      {replyTo && <div className="flex items-center justify-between border-t border-white/[.06] px-4 py-2 text-xs text-white/45"><span>Replying to {messages.find((message) => message.id === replyTo)?.alias ?? "a message"}</span><button onClick={() => setReplyTo(undefined)} aria-label="Cancel reply">×</button></div>}
      <form onSubmit={send} className="flex gap-2 border-t border-white/[.08] p-3"><input value={text} onChange={(event) => setText(event.target.value)} maxLength={200} disabled={locked || busy} placeholder={locked ? "Chat is locked" : "Say something kind…"} className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 px-3 text-sm placeholder:text-white/25 disabled:opacity-45" /><button disabled={locked || busy || !text.trim()} className="min-h-11 rounded-xl bg-[#d7f36a] px-4 text-sm font-bold text-[#171811] disabled:opacity-40">Send</button></form>
      {toast && <div role="status" className="absolute bottom-[68px] left-3 right-3 rounded-xl border border-white/10 bg-[#292923] px-3 py-2 text-xs text-white/80">{toast}</div>}
      {calloutOpen && <div className="absolute inset-0 z-10 grid place-items-center bg-black/75 p-4"><form onSubmit={callOut} className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#22221e] p-5"><div className="flex items-center justify-between"><h3 className="font-semibold">Call out an alias</h3><button type="button" aria-label="Close" onClick={() => setCalloutOpen(false)} className="text-white/45">×</button></div><p className="mt-1 text-xs leading-5 text-white/40">Pick the alias you suspect, then the person you think is behind it.</p><label className="mt-4 block text-xs text-white/45">Alias<select value={alias} onChange={(event) => setAlias(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-white/10 bg-[#161613] px-3 text-sm text-white">{state.aliases.map((item) => <option key={item.alias} value={item.alias}>{item.alias}</option>)}</select></label><label className="mt-3 block text-xs text-white/45">Who do you think it is?<select value={targetId} onChange={(event) => setTargetId(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-white/10 bg-[#161613] px-3 text-sm text-white">{state.players.filter((player) => !player.isMe).map((player) => <option key={player.playerId} value={player.playerId}>{player.nickname}</option>)}</select></label><button disabled={busy || !alias || !targetId} className="mt-4 min-h-11 w-full rounded-xl bg-[#ff775c] font-bold text-[#21120f] disabled:opacity-40">Make the callout</button></form></div>}
    </section>}
  </>;
}
