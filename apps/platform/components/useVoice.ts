"use client";
/**
 * useVoice — lightweight voice layer for the chat assistant.
 * Wraps the browser Web Speech API for both:
 *   • Text-to-Speech (speechSynthesis)  → reads assistant replies aloud
 *   • Speech-to-Text (SpeechRecognition) → lets users dictate questions
 * Degrades gracefully when the APIs are unavailable (e.g. Firefox STT).
 * No external service or API key required.
 */
import { useCallback, useEffect, useRef, useState } from "react";

// ─── Minimal typings (Web Speech API isn't in the standard DOM lib) ──────────
interface SpeechRecognitionResultLike {
  0: { transcript: string };
  isFinal: boolean;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

/** Strip markdown / emoji so speech sounds clean. */
export function stripForSpeech(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " code block ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^[>#\-*]\s?/gm, "")
    .replace(/[*_~`>#]/g, "")
    // strip most emoji / pictographs
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\uFE0F]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface VoiceApi {
  ttsSupported: boolean;
  sttSupported: boolean;
  autoSpeak: boolean;
  toggleAutoSpeak: () => void;
  speaking: boolean;
  speak: (text: string) => void;
  stopSpeaking: () => void;
  listening: boolean;
  startListening: () => void;
  stopListening: () => void;
}

export function useVoice(onTranscript: (text: string) => void): VoiceApi {
  const [ttsSupported, setTtsSupported] = useState(false);
  const [sttSupported, setSttSupported] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  // ── Capability detection + restore preference ─────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    const tts = "speechSynthesis" in window;
    setTtsSupported(tts);
    const Ctor = (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor });
    const SR = Ctor.SpeechRecognition ?? Ctor.webkitSpeechRecognition;
    setSttSupported(!!SR);
    try {
      if (localStorage.getItem("expleo_chat_voice") === "1") setAutoSpeak(true);
    } catch { /* ignore */ }
  }, []);

  // ── Text-to-Speech ─────────────────────────────────────────────────────────
  const stopSpeaking = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const speak = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const clean = stripForSpeech(text);
    if (!clean) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.rate = 1.04;
    utter.pitch = 1.0;
    utter.lang = "en-US";
    // Prefer a natural English voice if available
    const voices = window.speechSynthesis.getVoices();
    const preferred = voices.find(v => /en[-_]?(US|GB)/i.test(v.lang) && /natural|google|samantha|aria|jenny/i.test(v.name))
      ?? voices.find(v => /en[-_]/i.test(v.lang));
    if (preferred) utter.voice = preferred;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  }, []);

  const toggleAutoSpeak = useCallback(() => {
    setAutoSpeak(prev => {
      const next = !prev;
      try { localStorage.setItem("expleo_chat_voice", next ? "1" : "0"); } catch { /* ignore */ }
      if (!next) stopSpeaking();
      return next;
    });
  }, [stopSpeaking]);

  // ── Speech-to-Text ───────────────────────────────────────────────────────────
  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  const startListening = useCallback(() => {
    if (typeof window === "undefined") return;
    const Ctor = (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor });
    const SR = Ctor.SpeechRecognition ?? Ctor.webkitSpeechRecognition;
    if (!SR) return;
    // Stop any current playback so the mic doesn't pick it up
    stopSpeaking();
    const rec = new SR();
    rec.lang = "en-US";
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (e: SpeechRecognitionEventLike) => {
      const transcript = Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript).join(" ").trim();
      if (transcript) onTranscriptRef.current(transcript);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    try { rec.start(); setListening(true); } catch { setListening(false); }
  }, [stopSpeaking]);

  // ── Cleanup ────────────────────────────────────────────────────────────────
  useEffect(() => () => {
    try { recognitionRef.current?.abort(); } catch { /* ignore */ }
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  return {
    ttsSupported, sttSupported,
    autoSpeak, toggleAutoSpeak,
    speaking, speak, stopSpeaking,
    listening, startListening, stopListening,
  };
}
