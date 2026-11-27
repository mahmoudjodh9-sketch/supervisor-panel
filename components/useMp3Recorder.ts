"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Mp3Streamer } from "@/lib/mp3-streamer";
import { ENVELOPE_HZ, envelopeFromRms } from "@/lib/audio-envelope";

export type RecorderState = "idle" | "recording" | "paused" | "stopped";
export type RecorderError = "denied" | "nomic" | "unsupported" | "failed" | null;

export interface RecordedAudio {
  file: File;
  durationSeconds: number;
  envelope: string | null;
}

// معالج صوت بيجمّع عينات الميكروفون ويبعتها كل ~4096 عينة (بيشتغل في thread الصوت)
const WORKLET_CODE = `
class CaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(4096);
    this.offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (input && input[0]) {
      const channel = input[0];
      for (let i = 0; i < channel.length; i++) {
        this.buffer[this.offset++] = channel[i];
        if (this.offset === this.buffer.length) {
          this.port.postMessage(this.buffer.slice(0));
          this.offset = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("capture-processor", CaptureProcessor);
`;

/**
 * تسجيل بالمايك من المتصفح مع تحويل مباشر لـ MP3 (يتقدّم صح في التطبيق)،
 * وحساب علو الصوت أثناء التسجيل (للنيون). فيه إيقاف مؤقت واستئناف.
 */
export function useMp3Recorder() {
  const [state, setState] = useState<RecorderState>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<RecorderError>(null);

  const ctxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nodeRef = useRef<AudioWorkletNode | null>(null);
  const streamerRef = useRef<Mp3Streamer | null>(null);
  const pausedRef = useRef(false);
  const samplesRef = useRef(0);
  const rateRef = useRef(48000);
  const rmsRef = useRef<number[]>([]);
  const accRef = useRef({ sum: 0, count: 0 });
  const peakRef = useRef(0.05);
  const lastSecondRef = useRef(-1);

  const teardown = useCallback(async () => {
    try {
      nodeRef.current?.disconnect();
      if (nodeRef.current) nodeRef.current.port.onmessage = null;
    } catch {}
    nodeRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    const ctx = ctxRef.current;
    ctxRef.current = null;
    if (ctx && ctx.state !== "closed") {
      try {
        await ctx.close();
      } catch {}
    }
  }, []);

  useEffect(() => {
    return () => {
      void teardown();
    };
  }, [teardown]);

  function handleChunk(samples: Float32Array) {
    if (pausedRef.current) return;
    const streamer = streamerRef.current;
    if (!streamer) return;

    streamer.push(samples);
    samplesRef.current += samples.length;

    // مستوى الصوت: RMS لكل 1/10 ثانية (للنيون) + مستوى لحظي لعداد الشاشة
    const rate = rateRef.current;
    const windowSize = Math.floor(rate / ENVELOPE_HZ);
    const acc = accRef.current;
    let chunkSum = 0;
    for (let i = 0; i < samples.length; i++) {
      const sq = samples[i] * samples[i];
      chunkSum += sq;
      acc.sum += sq;
      acc.count++;
      if (acc.count >= windowSize) {
        rmsRef.current.push(Math.sqrt(acc.sum / acc.count));
        acc.sum = 0;
        acc.count = 0;
      }
    }
    const chunkRms = Math.sqrt(chunkSum / samples.length);
    peakRef.current = Math.max(peakRef.current * 0.998, chunkRms, 0.02);
    setLevel(Math.min(1, chunkRms / peakRef.current));

    const seconds = Math.floor(samplesRef.current / rate);
    if (seconds !== lastSecondRef.current) {
      lastSecondRef.current = seconds;
      setElapsed(seconds);
    }
  }

  const start = useCallback(async () => {
    setError(null);
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof AudioWorkletNode === "undefined"
      ) {
        setError("unsupported");
        return;
      }

      // AGC مقفول عشان الصمت يفضل صمت (وإلا بيرفع الضوضاء والنيون ما يختفيش)
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false },
      });
      streamRef.current = stream;

      const ctx = new AudioContext();
      ctxRef.current = ctx;
      if (ctx.state === "suspended") await ctx.resume();

      const moduleUrl = URL.createObjectURL(new Blob([WORKLET_CODE], { type: "text/javascript" }));
      try {
        await ctx.audioWorklet.addModule(moduleUrl);
      } finally {
        URL.revokeObjectURL(moduleUrl);
      }

      rateRef.current = ctx.sampleRate;
      streamerRef.current = new Mp3Streamer(ctx.sampleRate);
      samplesRef.current = 0;
      rmsRef.current = [];
      accRef.current = { sum: 0, count: 0 };
      peakRef.current = 0.05;
      lastSecondRef.current = -1;
      pausedRef.current = false;
      setElapsed(0);
      setLevel(0);

      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, "capture-processor");
      node.port.onmessage = (e: MessageEvent<Float32Array>) => handleChunk(e.data);
      nodeRef.current = node;

      // نوصّل النود للمخرج بصوت صفر علشان المتصفح يفضل يشغّلها من غير ما نسمع صدى
      const mute = ctx.createGain();
      mute.gain.value = 0;
      source.connect(node);
      node.connect(mute);
      mute.connect(ctx.destination);

      setState("recording");
    } catch (e) {
      await teardown();
      const name = (e as { name?: string })?.name;
      if (name === "NotAllowedError" || name === "SecurityError") setError("denied");
      else if (name === "NotFoundError" || name === "OverconstrainedError") setError("nomic");
      else setError("failed");
      setState("idle");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teardown]);

  const pause = useCallback(() => {
    pausedRef.current = true;
    setState("paused");
  }, []);

  const resume = useCallback(() => {
    pausedRef.current = false;
    setState("recording");
  }, []);

  /** بينهي التسجيل ويرجّع ملف MP3 جاهز للرفع. */
  const stop = useCallback(async (): Promise<RecordedAudio | null> => {
    const streamer = streamerRef.current;
    const rate = rateRef.current;
    const samples = samplesRef.current;
    const rms = rmsRef.current.slice();
    streamerRef.current = null;
    await teardown();
    setLevel(0);
    if (!streamer || samples === 0) {
      setState("idle");
      return null;
    }

    const mp3 = streamer.finish();
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    const file = new File([mp3 as BlobPart], `recording-${stamp}.mp3`, { type: "audio/mpeg" });
    setState("stopped");
    return { file, durationSeconds: samples / rate, envelope: envelopeFromRms(rms) };
  }, [teardown]);

  /** إلغاء التسجيل الحالي أو المسجّل (إعادة من الأول). */
  const reset = useCallback(async () => {
    streamerRef.current = null;
    await teardown();
    pausedRef.current = false;
    samplesRef.current = 0;
    rmsRef.current = [];
    setElapsed(0);
    setLevel(0);
    setError(null);
    setState("idle");
  }, [teardown]);

  return { state, elapsed, level, error, start, pause, resume, stop, reset };
}
