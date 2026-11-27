"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Mic, X, UploadCloud, Pause, Play, Square, RotateCcw } from "lucide-react";
import { useLocale } from "@/contexts/LocaleContext";
import {
  createRecordingUpload,
  finalizeRecording,
  renameRecording,
} from "@/app/content/recordings-actions";
import { computeEnvelopeFromFile } from "@/lib/audio-envelope";
import { useMp3Recorder, type RecordedAudio } from "@/components/useMp3Recorder";
import type { LectureItemRow } from "@/lib/lectures";

const TXT = {
  ar: {
    titleNew: "ريكورد صوتي",
    titleEdit: "تعديل الريكورد",
    nameLabel: "اسم الريكورد",
    tabFile: "رفع ملف",
    tabMic: "تسجيل بالمايك",
    fileLabel: "ملف الصوت",
    chooseFile: "اختار ملف صوت",
    formats: "الصيغ المدعومة: mp3 و m4a و aac و wav و ogg و opus و flac — حد أقصى 300MB (الأفضل m4a أو mp3)",
    webmNotSupported:
      "ملفات webm غير مدعومة (غالبًا بتبقى مسجّلة من المتصفح، والتقديم جوه الريكورد مش بيشتغل معاها). حوّلها لـ m4a أو mp3 وارفعها تاني.",
    nameRequired: "اسم الريكورد مطلوب",
    fileRequired: "اختار ملف الصوت أو سجّل بالمايك الأول",
    cancel: "إلغاء",
    save: "حفظ",
    saving: "جارٍ الحفظ...",
    upload: "رفع الريكورد",
    uploading: "جارٍ الرفع...",
    analyzing: "جارٍ تحليل الصوت...",
    finalizing: "جارٍ الإنهاء...",
    corsHint:
      "فشل الرفع إلى R2. غالبًا إعداد CORS على الـBucket ناقص أو مش بيسمح بدومين اللوحة، راجع إعداد CORS في Cloudflare.",
    uploadError: "فشل الرفع",
    editHint: "ملف الصوت نفسه مش بيتغيّر من هنا. لو عايز تستبدله احذف الريكورد وارفع واحد جديد.",
    micHint:
      "اسمح للمتصفح بالمايك لما يسألك. التسجيل بيتحوّل MP3 تلقائيًا وبيتقدّم صح في التطبيق.",
    micStart: "ابدأ التسجيل",
    micPause: "إيقاف مؤقت",
    micResume: "استئناف",
    micStop: "إنهاء التسجيل",
    micRedo: "إعادة التسجيل",
    micRecording: "جارٍ التسجيل",
    micPaused: "متوقف مؤقتًا",
    micKeepOpen: "ماتقفلش الصفحة أثناء التسجيل.",
    micPreview: "اسمع التسجيل قبل الرفع",
    micDenied: "المتصفح مانع الوصول للمايك. اسمح بيه من إعدادات الموقع وجرّب تاني.",
    micNoMic: "مفيش مايك متوصّل بالجهاز.",
    micUnsupported: "المتصفح ده مش بيدعم التسجيل. استخدم Chrome أو Edge أو Firefox أو Safari حديث، وعلى HTTPS.",
    micFailed: "تعذر بدء التسجيل. جرّب تاني.",
    defaultName: "ريكورد",
    min: "د",
  },
  en: {
    titleNew: "Audio recording",
    titleEdit: "Edit recording",
    nameLabel: "Recording name",
    tabFile: "Upload a file",
    tabMic: "Record with mic",
    fileLabel: "Audio file",
    chooseFile: "Choose an audio file",
    formats: "Supported: mp3, m4a, aac, wav, ogg, opus, flac — max 300MB (m4a or mp3 recommended)",
    webmNotSupported:
      "WebM files aren't supported (they're usually browser recordings, and seeking inside them doesn't work). Convert to m4a or mp3 and upload again.",
    nameRequired: "Recording name is required",
    fileRequired: "Choose an audio file or record with the mic first",
    cancel: "Cancel",
    save: "Save",
    saving: "Saving...",
    upload: "Upload recording",
    uploading: "Uploading...",
    analyzing: "Analyzing audio...",
    finalizing: "Finishing...",
    corsHint:
      "Upload to R2 failed. The bucket's CORS setting is probably missing or doesn't allow this panel's domain. Check CORS in Cloudflare.",
    uploadError: "Upload failed",
    editHint: "The audio file itself can't be changed here. To replace it, delete the recording and upload a new one.",
    micHint:
      "Allow the microphone when the browser asks. The recording is converted to MP3 automatically and seeks correctly in the app.",
    micStart: "Start recording",
    micPause: "Pause",
    micResume: "Resume",
    micStop: "Finish recording",
    micRedo: "Record again",
    micRecording: "Recording",
    micPaused: "Paused",
    micKeepOpen: "Don't close this page while recording.",
    micPreview: "Listen before uploading",
    micDenied: "The browser blocked microphone access. Allow it in the site settings and try again.",
    micNoMic: "No microphone is connected.",
    micUnsupported: "This browser can't record. Use a recent Chrome, Edge, Firefox or Safari over HTTPS.",
    micFailed: "Couldn't start recording. Try again.",
    defaultName: "Recording",
    min: "min",
  },
} as const;

const ERROR_EN: Record<string, string> = {
  "غير مصرّح": "Not authorized",
  "المحاضرة مطلوبة": "Lecture is required",
  "نوع الملف غير مدعوم (mp3, m4a, aac, wav, ogg, opus, flac)":
    "Unsupported file type (mp3, m4a, aac, wav, ogg, opus, flac)",
  "ملفات webm غير مدعومة (التقديم جوه الريكورد مش بيشتغل معاها) — حوّلها لـ m4a أو mp3 وارفعها تاني":
    "WebM files aren't supported (seeking inside them doesn't work) — convert to m4a or mp3 and upload again",
  "الملف فاضي": "The file is empty",
  "حجم الملف أكبر من 300MB": "The file is larger than 300MB",
  "المحاضرة غير موجودة": "Lecture not found",
  "المادة غير مرتبطة بقناة": "The course is not linked to a channel",
  "القناة دي مش مربوطة بحساب R2 — اربطها من لوحة المالك (حسابات R2)":
    "This channel is not linked to an R2 account — link it from the owner panel (R2 Accounts)",
  "حساب R2 غير موجود": "R2 account not found",
  "تعذر تجهيز الرفع": "Could not prepare the upload",
  "عنوان الريكورد مطلوب": "Recording name is required",
  "مفتاح الملف غير صالح": "Invalid file key",
  "الملف مش موجود على R2 — الرفع ما اكتملش": "The file isn't on R2 — the upload didn't complete",
  "الريكورد غير موجود": "Recording not found",
};

const inputClass =
  "w-full rounded-lg bg-[var(--glass-highlight)] border border-[var(--glass-border)] px-3 py-2 text-sm outline-none focus:border-[var(--ice-300)] transition";

function readDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const audio = new Audio();
      audio.preload = "metadata";
      audio.onloadedmetadata = () => {
        const d = Number.isFinite(audio.duration) ? audio.duration : null;
        URL.revokeObjectURL(url);
        resolve(d);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      audio.src = url;
    } catch {
      resolve(null);
    }
  });
}

function fmtClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function RecordingUploadModal({
  lectureId,
  lecturePath,
  editing,
  onClose,
  onSaved,
}: {
  lectureId: string;
  lecturePath: string;
  editing: LectureItemRow | null;
  onClose: () => void;
  onSaved: (item: LectureItemRow, isNew: boolean) => void;
}) {
  const { locale } = useLocale();
  const b = TXT[locale];
  const tr = (msg: string | null) => (msg && locale === "en" ? ERROR_EN[msg] ?? msg : msg);

  const [title, setTitle] = useState(editing?.title ?? "");
  const [inputMode, setInputMode] = useState<"file" | "mic">("file");
  const [file, setFile] = useState<File | null>(null);
  const [recorded, setRecorded] = useState<RecordedAudio | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "analyzing" | "uploading" | "finalizing">("idle");
  const [progress, setProgress] = useState(0);
  const [isPending, startTransition] = useTransition();
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const rec = useMp3Recorder();
  const recordingActive = rec.state === "recording" || rec.state === "paused";
  const busy = phase !== "idle" || isPending || recordingActive;

  const previewUrl = useMemo(() => (recorded ? URL.createObjectURL(recorded.file) : null), [recorded]);
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const micErrorText =
    rec.error === "denied"
      ? b.micDenied
      : rec.error === "nomic"
        ? b.micNoMic
        : rec.error === "unsupported"
          ? b.micUnsupported
          : rec.error === "failed"
            ? b.micFailed
            : null;

  async function switchMode(next: "file" | "mic") {
    if (busy || next === inputMode) return;
    await rec.reset();
    setRecorded(null);
    setFile(null);
    setError(null);
    setInputMode(next);
  }

  async function handleStop() {
    const r = await rec.stop();
    if (!r) return;
    setRecorded(r);
    setFile(r.file);
    if (!title.trim()) setTitle(`${b.defaultName} ${new Date().toISOString().slice(0, 10)}`);
  }

  async function handleRedo() {
    await rec.reset();
    setRecorded(null);
    setFile(null);
  }

  function putToR2(uploadUrl: string, contentType: string, f: File): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.open("PUT", uploadUrl);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else reject(new Error(`${b.uploadError} (${xhr.status})`));
      };
      xhr.onerror = () => reject(new Error(b.corsHint));
      xhr.onabort = () => reject(new Error(b.uploadError));
      xhr.send(f);
    });
  }

  async function handleUpload() {
    if (!title.trim()) return setError(b.nameRequired);
    if (!file) return setError(b.fileRequired);
    if (file.name.toLowerCase().endsWith(".webm")) return setError(b.webmNotSupported);
    setError(null);
    setPhase("uploading");
    setProgress(0);

    try {
      const prep = await createRecordingUpload(lectureId, file.name, file.size);
      if (prep.error || !prep.uploadUrl || !prep.key || !prep.contentType) {
        setError(tr(prep.error) ?? b.uploadError);
        setPhase("idle");
        return;
      }

      // تسجيل المايك: المدة وعلو الصوت جاهزين من التسجيل نفسه. ملف مرفوع: بنحسبهم من الملف
      const fromMic = recorded !== null && recorded.file === file;
      let duration: number | null;
      let envelope: string | null;
      if (fromMic && recorded) {
        duration = recorded.durationSeconds;
        envelope = recorded.envelope;
      } else {
        duration = await readDuration(file);
        setPhase("analyzing");
        envelope = await computeEnvelopeFromFile(file);
      }

      setPhase("uploading");
      setProgress(0);
      await putToR2(prep.uploadUrl, prep.contentType, file);

      setPhase("finalizing");
      const res = await finalizeRecording(lectureId, title.trim(), prep.key, duration, envelope, lecturePath);
      if (res.error || !res.itemId) {
        setError(tr(res.error) ?? b.uploadError);
        setPhase("idle");
        return;
      }

      setPhase("idle");
      onSaved(
        {
          id: res.itemId,
          lectureId,
          type: "record",
          title: title.trim(),
          url: prep.key,
          orderIndex: 999999,
          createdAt: new Date().toISOString(),
        },
        true
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : b.uploadError);
      setPhase("idle");
    }
  }

  function handleRename() {
    if (!editing) return;
    if (!title.trim()) return setError(b.nameRequired);
    setError(null);
    startTransition(async () => {
      const res = await renameRecording(editing.id, title, lecturePath);
      if (res.error) {
        setError(tr(res.error));
        return;
      }
      onSaved({ ...editing, title: title.trim() }, false);
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (editing) handleRename();
    else handleUpload();
  }

  const tabClass = (active: boolean) =>
    `flex-1 rounded-lg px-3 py-2 text-xs font-medium border transition disabled:opacity-50 ${
      active
        ? "bg-[var(--ice-300)]/20 border-[var(--ice-300)] text-[var(--ice-300)]"
        : "border-[var(--glass-border)] text-[var(--text-secondary)]"
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="glass-panel-strong w-full max-w-md rounded-2xl p-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Mic size={18} className="text-[var(--ice-300)]" />
            <h2 className="font-semibold text-base">{editing ? b.titleEdit : b.titleNew}</h2>
          </div>
          <button
            onClick={onClose}
            disabled={busy}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-highlight)] transition disabled:opacity-40"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-[var(--text-muted)]">{b.nameLabel}</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} className={inputClass} />
          </div>

          {!editing && (
            <div className="flex gap-2">
              <button type="button" disabled={busy} onClick={() => switchMode("file")} className={tabClass(inputMode === "file")}>
                {b.tabFile}
              </button>
              <button type="button" disabled={busy} onClick={() => switchMode("mic")} className={tabClass(inputMode === "mic")}>
                {b.tabMic}
              </button>
            </div>
          )}

          {!editing && inputMode === "file" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-[var(--text-muted)]">{b.fileLabel}</label>
              <label className="cursor-pointer rounded-xl border border-dashed border-[var(--glass-border)] px-3 py-4 text-xs text-[var(--text-secondary)] hover:border-[var(--ice-300)] transition text-center">
                {file ? `${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)` : b.chooseFile}
                <input
                  type="file"
                  accept=".mp3,.m4a,.aac,.wav,.ogg,.opus,.flac,audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/ogg,audio/flac"
                  disabled={busy}
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <p className="text-[11px] text-[var(--text-muted)]">{b.formats}</p>
            </div>
          )}

          {!editing && inputMode === "mic" && (
            <div className="flex flex-col gap-3 rounded-xl border border-[var(--glass-border)] p-3">
              {!recordingActive && !recorded && (
                <>
                  <button
                    type="button"
                    onClick={() => void rec.start()}
                    disabled={busy}
                    className="accent-gradient flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
                  >
                    <Mic size={18} />
                    {b.micStart}
                  </button>
                  <p className="text-[11px] text-[var(--text-muted)]">{b.micHint}</p>
                </>
              )}

              {recordingActive && (
                <div className="flex flex-col items-center gap-3">
                  <div className="relative flex h-24 w-24 items-center justify-center">
                    <div
                      className="absolute rounded-full transition-all duration-100"
                      style={{
                        width: `${64 + rec.level * 32}px`,
                        height: `${64 + rec.level * 32}px`,
                        background: `radial-gradient(circle, rgba(24,200,255,${0.15 + rec.level * 0.5}) 0%, rgba(24,200,255,0) 70%)`,
                        boxShadow: rec.level > 0.05 ? `0 0 ${10 + rec.level * 34}px rgba(24,200,255,${rec.level * 0.8})` : "none",
                      }}
                    />
                    <div
                      className="relative flex h-14 w-14 items-center justify-center rounded-full border"
                      style={{ borderColor: `rgba(24,200,255,${0.3 + rec.level * 0.7})`, color: "#18C8FF" }}
                    >
                      <Mic size={24} />
                    </div>
                  </div>
                  <p className="font-mono text-2xl tracking-wider" dir="ltr">
                    {fmtClock(rec.elapsed)}
                  </p>
                  <p className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                    <span className={`h-2 w-2 rounded-full ${rec.state === "recording" ? "bg-red-500 animate-pulse" : "bg-amber-400"}`} />
                    {rec.state === "recording" ? b.micRecording : b.micPaused}
                  </p>
                  <div className="flex items-center gap-2">
                    {rec.state === "recording" ? (
                      <button
                        type="button"
                        onClick={rec.pause}
                        className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--ice-300)] transition"
                      >
                        <Pause size={14} />
                        {b.micPause}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={rec.resume}
                        className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-3 py-2 text-xs font-medium text-[var(--ice-300)] hover:border-[var(--ice-300)] transition"
                      >
                        <Play size={14} />
                        {b.micResume}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleStop()}
                      className="flex items-center gap-1.5 rounded-lg bg-[var(--danger)] px-3 py-2 text-xs font-semibold text-white hover:brightness-110 transition"
                    >
                      <Square size={13} />
                      {b.micStop}
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--text-muted)]">{b.micKeepOpen}</p>
                </div>
              )}

              {!recordingActive && recorded && previewUrl && (
                <div className="flex flex-col gap-2">
                  <p className="text-xs text-[var(--text-secondary)]">
                    {b.micPreview} — {fmtClock(recorded.durationSeconds)} • {(recorded.file.size / (1024 * 1024)).toFixed(1)} MB
                  </p>
                  <audio src={previewUrl} controls className="w-full" />
                  <button
                    type="button"
                    onClick={() => void handleRedo()}
                    disabled={busy}
                    className="self-start flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--ice-300)] transition disabled:opacity-50"
                  >
                    <RotateCcw size={13} />
                    {b.micRedo}
                  </button>
                </div>
              )}

              {micErrorText && <p className="text-xs text-[var(--danger)]">{micErrorText}</p>}
            </div>
          )}

          {editing && <p className="text-[11px] text-[var(--text-muted)]">{b.editHint}</p>}

          {phase !== "idle" && (
            <div className="flex flex-col gap-1">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--glass-highlight)]">
                <div
                  className="h-full accent-gradient transition-all"
                  style={{ width: `${phase === "finalizing" ? 100 : phase === "analyzing" ? 0 : progress}%` }}
                />
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                {phase === "finalizing"
                  ? b.finalizing
                  : phase === "analyzing"
                    ? b.analyzing
                    : `${b.uploading} ${progress}%`}
              </p>
            </div>
          )}

          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-lg px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition disabled:opacity-40"
            >
              {b.cancel}
            </button>
            <button
              type="submit"
              disabled={busy || (!editing && !file)}
              className="accent-gradient flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
            >
              {!editing && <UploadCloud size={14} />}
              {editing ? (isPending ? b.saving : b.save) : phase !== "idle" ? b.uploading : b.upload}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
