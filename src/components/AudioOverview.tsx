"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconHeadphones, IconPlay, IconPause, IconStop } from "@/components/Icons";
import { getModel } from "@/lib/clientModel";

interface Turn { speaker: string; text: string }
export interface Overview {
  id: string;
  title: string;
  tone: string;
  length: string;
  turns: Turn[];
  created_at: string;
}

const TONES = [
  { key: "conversational", label: "Conversational" },
  { key: "energetic", label: "Energetic" },
  { key: "formal", label: "Formal" },
  { key: "deepdive", label: "Deep dive" },
];
const LENGTHS = [
  { key: "short", label: "Short · ~2 min" },
  { key: "medium", label: "Medium · ~5 min" },
  { key: "long", label: "Long · ~10 min" },
];

export default function AudioOverview({
  notebookId,
  overviews,
  hasSources,
  onChange,
  onClose,
}: {
  notebookId: string;
  overviews: Overview[];
  hasSources: boolean;
  onChange: () => void;
  onClose: () => void;
}) {
  const [tone, setTone] = useState("conversational");
  const [length, setLength] = useState("medium");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [current, setCurrent] = useState<Overview | null>(overviews[0] ?? null);

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceA, setVoiceA] = useState("");
  const [voiceB, setVoiceB] = useState("");
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);

  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [activeTurn, setActiveTurn] = useState(-1);
  const cancelRef = useRef(false);
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;

  // Load OS voices (populated asynchronously in most browsers).
  useEffect(() => {
    if (!supported) return;
    const load = () => {
      const v = window.speechSynthesis.getVoices();
      if (v.length) {
        setVoices(v);
        const en = v.filter((x) => x.lang.startsWith("en"));
        const pool = en.length ? en : v;
        setVoiceA((a) => a || pool[0]?.voiceURI || "");
        setVoiceB((b) => b || (pool[1] ?? pool[0])?.voiceURI || "");
      }
    };
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, [supported]);

  const stop = useCallback(() => {
    cancelRef.current = true;
    if (supported) window.speechSynthesis.cancel();
    setPlaying(false);
    setPaused(false);
    setActiveTurn(-1);
  }, [supported]);

  // Stop speech when the modal unmounts.
  useEffect(() => () => {
    if (supported) window.speechSynthesis.cancel();
  }, [supported]);

  // Esc closes the modal (and stops any playback).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        stop();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stop, onClose]);

  function play(ov: Overview, from = 0) {
    if (!supported) return;
    setCurrent(ov);
    cancelRef.current = false;
    window.speechSynthesis.cancel();
    const speakers = [...new Set(ov.turns.map((t) => t.speaker))];
    setPlaying(true);
    setPaused(false);

    let i = from;
    const next = () => {
      if (cancelRef.current) return;
      if (i >= ov.turns.length) {
        setPlaying(false);
        setActiveTurn(-1);
        return;
      }
      setActiveTurn(i);
      const t = ov.turns[i];
      const u = new SpeechSynthesisUtterance(t.text);
      const wantURI = t.speaker === speakers[0] ? voiceA : voiceB;
      const v = voices.find((x) => x.voiceURI === wantURI);
      if (v) u.voice = v;
      u.rate = rate;
      u.pitch = pitch;
      u.onend = () => {
        i += 1;
        next();
      };
      u.onerror = () => {
        i += 1;
        next();
      };
      window.speechSynthesis.speak(u);
    };
    next();
  }

  function togglePause() {
    if (!supported) return;
    if (paused) {
      window.speechSynthesis.resume();
      setPaused(false);
    } else {
      window.speechSynthesis.pause();
      setPaused(true);
    }
  }

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/notebooks/${notebookId}/audio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tone, length, model: getModel() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "generation failed");
      onChange();
      setCurrent(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "generation failed");
    } finally {
      setBusy(false);
    }
  }

  async function remove(overviewId: string) {
    stop();
    await fetch(`/api/notebooks/${notebookId}/audio`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ overviewId }),
    });
    if (current?.id === overviewId) setCurrent(null);
    onChange();
  }

  const speakers = current ? [...new Set(current.turns.map((t) => t.speaker))] : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/75 backdrop-blur-sm animate-fade-in"
      onClick={() => {
        stop();
        onClose();
      }}
    >
      <div
        className="bg-bark border border-edge2 rounded-2xl w-full max-w-4xl h-[82vh] flex flex-col sm:flex-row overflow-hidden animate-pop shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        {/* left rail */}
        <div className="sm:w-64 w-full border-b sm:border-b-0 sm:border-r border-edge flex flex-col shrink-0 bg-canvas/50 max-sm:max-h-[45%]">
          <div className="px-4 py-3 border-b border-edge flex items-center gap-2">
            <IconHeadphones className="w-4 h-4 text-accent" />
            <span className="font-medium text-ink text-sm">Audio Overview</span>
          </div>
          <div className="p-3 space-y-3 border-b border-edge">
            <label className="block">
              <span className="text-[10px] uppercase tracking-wider text-faint">Tone</span>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="mt-1 w-full bg-surface border border-edge rounded-lg px-2 py-1.5 text-xs outline-none focus:border-accent/40"
              >
                {TONES.map((t) => (
                  <option key={t.key} value={t.key}>{t.label}</option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[10px] uppercase tracking-wider text-faint">Length</span>
              <select
                value={length}
                onChange={(e) => setLength(e.target.value)}
                className="mt-1 w-full bg-surface border border-edge rounded-lg px-2 py-1.5 text-xs outline-none focus:border-accent/40"
              >
                {LENGTHS.map((l) => (
                  <option key={l.key} value={l.key}>{l.label}</option>
                ))}
              </select>
            </label>
            <button
              disabled={busy || !hasSources}
              onClick={generate}
              className="w-full bg-accent text-canvas rounded-lg py-2 text-xs font-semibold disabled:opacity-40 hover:bg-accent-bright transition flex items-center justify-center gap-1.5"
            >
              {busy && (
                <span className="inline-block w-3 h-3 rounded-full border-2 border-canvas/40 border-t-canvas animate-spin" />
              )}
              {busy ? "Writing…" : "Generate"}
            </button>
            {!hasSources && (
              <p className="text-[10px] text-faint">Add a source first.</p>
            )}
            {error && <p className="text-[10px] text-red-400">{error}</p>}
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            <div className="text-[10px] uppercase tracking-wider text-faint px-2 py-1.5">
              Episodes
            </div>
            {overviews.map((o) => (
              <div
                key={o.id}
                onClick={() => {
                  stop();
                  setCurrent(o);
                }}
                className={`group flex items-center gap-2 rounded-lg px-2.5 py-2 cursor-pointer transition ${
                  current?.id === o.id ? "bg-surface2" : "hover:bg-surface"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-ink truncate">{o.title}</div>
                  <div className="text-[10px] text-faint capitalize">
                    {o.tone} · {o.length}
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    remove(o.id);
                  }}
                  aria-label={`Delete episode: ${o.title}`}
                  className="text-faint hover:text-red-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-xs transition"
                >
                  ✕
                </button>
              </div>
            ))}
            {overviews.length === 0 && (
              <p className="text-[10px] text-faint px-2 py-2">
                Generate your first episode.
              </p>
            )}
          </div>
        </div>

        {/* player */}
        <div className="flex-1 flex flex-col min-w-0">
          <div className="px-5 py-3 border-b border-edge flex items-center gap-3">
            <h2 className="font-medium text-ink text-sm truncate">
              {current ? current.title : "Audio Overview"}
            </h2>
            <button
              onClick={() => {
                stop();
                onClose();
              }}
              aria-label="Close audio overview"
              className="ml-auto text-faint hover:text-ink text-sm transition"
            >
              ✕
            </button>
          </div>

          {!supported && (
            <div className="px-6 py-4 text-xs text-amber-400/90">
              Your browser doesn&apos;t support speech synthesis — the transcript still
              works.
            </div>
          )}

          {current ? (
            <>
              {/* controls */}
              <div className="px-5 py-3 border-b border-edge space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider text-faint">
                      {speakers[0] || "Host A"} voice
                    </span>
                    <select
                      value={voiceA}
                      onChange={(e) => setVoiceA(e.target.value)}
                      className="mt-1 w-full bg-surface border border-edge rounded-lg px-2 py-1.5 text-xs outline-none focus:border-accent/40"
                    >
                      {voices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider text-faint">
                      {speakers[1] || "Host B"} voice
                    </span>
                    <select
                      value={voiceB}
                      onChange={(e) => setVoiceB(e.target.value)}
                      className="mt-1 w-full bg-surface border border-edge rounded-lg px-2 py-1.5 text-xs outline-none focus:border-accent/40"
                    >
                      {voices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider text-faint">
                      Speed {rate.toFixed(1)}×
                    </span>
                    <input
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.1}
                      value={rate}
                      onChange={(e) => setRate(parseFloat(e.target.value))}
                      className="w-full accent-[var(--color-accent)]"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider text-faint">
                      Pitch {pitch.toFixed(1)}
                    </span>
                    <input
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.1}
                      value={pitch}
                      onChange={(e) => setPitch(parseFloat(e.target.value))}
                      className="w-full accent-[var(--color-accent)]"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  {!playing ? (
                    <button
                      onClick={() => play(current, 0)}
                      disabled={!supported}
                      className="inline-flex items-center gap-1.5 bg-accent text-canvas rounded-lg px-4 py-1.5 text-xs font-semibold disabled:opacity-40 hover:bg-accent-bright transition"
                    >
                      <IconPlay className="w-3.5 h-3.5" /> Play
                    </button>
                  ) : (
                    <button
                      onClick={togglePause}
                      className="inline-flex items-center gap-1.5 bg-surface2 border border-edge2 text-ink rounded-lg px-4 py-1.5 text-xs font-semibold hover:bg-surface transition"
                    >
                      {paused ? <IconPlay className="w-3.5 h-3.5" /> : <IconPause className="w-3.5 h-3.5" />}
                      {paused ? "Resume" : "Pause"}
                    </button>
                  )}
                  <button
                    onClick={stop}
                    disabled={!playing}
                    className="inline-flex items-center gap-1.5 border border-edge text-muted rounded-lg px-3 py-1.5 text-xs disabled:opacity-40 hover:text-ink transition"
                  >
                    <IconStop className="w-3.5 h-3.5" /> Stop
                  </button>
                  <span className="text-[10px] text-faint ml-auto">
                    {current.turns.length} lines
                  </span>
                </div>
              </div>

              {/* transcript */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-2.5">
                {current.turns.map((t, i) => (
                  <div
                    key={i}
                    onClick={() => play(current, i)}
                    className={`flex gap-2.5 text-sm cursor-pointer rounded-lg px-2 py-1.5 -mx-2 transition ${
                      activeTurn === i ? "bg-accent/10" : "hover:bg-surface"
                    }`}
                  >
                    <span
                      className={`text-[11px] font-semibold shrink-0 w-10 pt-0.5 ${
                        t.speaker === speakers[0] ? "text-accent" : "text-accent2"
                      }`}
                    >
                      {t.speaker}
                    </span>
                    <span className={activeTurn === i ? "text-ink" : "text-muted"}>
                      {t.text}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex-1 grid place-items-center">
              <div className="text-center">
                <IconHeadphones className="w-9 h-9 text-accent mx-auto mb-3" />
                <p className="text-muted text-sm">
                  Generate a two-host audio overview of this notebook.
                </p>
                <p className="text-faint text-xs mt-1">
                  Pick a tone and length on the left, then press Generate.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
