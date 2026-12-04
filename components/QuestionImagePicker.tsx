"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { useLocale } from "@/contexts/LocaleContext";
import {
  createQuestionImageUpload,
  finalizeQuestionImage,
  discardQuestionImages,
  getQuestionImageUrls,
} from "@/app/content/question-image-actions";

// اختيار صورة (اختياري) لسؤال أو إجابة أو اختيار. الرفع مباشر من المتصفح لـR2.
// 𝓐𝓑𝓞 𝓖𝓞𝓓𝓐𝓐

const TXT = {
  ar: { add: "إضافة صورة", remove: "حذف الصورة", uploading: "جاري الرفع...", failed: "تعذر رفع الصورة" },
  en: { add: "Add image", remove: "Remove image", uploading: "Uploading...", failed: "Could not upload the image" },
} as const;

const MAX_SIDE = 1600;
const COMPRESS_ABOVE_BYTES = 1.2 * 1024 * 1024;

/** ids الصور اللي اترفعت في الفورم الحالي (علشان نمسح اللي ما اتحفظتش) */
export type ImageSession = React.MutableRefObject<Set<string>>;

export function useImageSession(): ImageSession {
  return useRef<Set<string>>(new Set());
}

/** بيمسح صور الفورم اللي اترفعت وما اتحفظتش (أي صورة لسه مربوطة بسؤال بتتسيب) */
export async function discardSessionImages(session: ImageSession): Promise<void> {
  const ids = Array.from(session.current);
  session.current.clear();
  if (ids.length > 0) await discardQuestionImages(ids);
}

/** بيصغّر الصور الكبيرة (أقصى 1600px) علشان تتحمّل بسرعة عند الطالب */
async function prepareImage(file: File): Promise<File> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= COMPRESS_ABOVE_BYTES) {
    bitmap.close();
    return file;
  }

  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }
  ctx.drawImage(bitmap, 0, 0, w, h);

  const toBlob = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

  let out = await toBlob("image/webp", 0.85);
  if (!out || out.type !== "image/webp") {
    // متصفح مش بيدعم ترميز webp: jpeg على خلفية بيضا
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    out = await toBlob("image/jpeg", 0.88);
  }
  bitmap.close();

  if (!out || (scale === 1 && out.size >= file.size)) return file;
  const base = file.name.replace(/\.[^.]+$/, "") || "image";
  const ext = out.type === "image/webp" ? "webp" : "jpg";
  return new File([out], `${base}.${ext}`, { type: out.type });
}

/** رفع صورة واحدة: تصغير ← رفع مباشر لـR2 ← تسجيل. error = "failed" معناها فشل عام. */
export async function uploadQuestionImage(
  lectureId: string,
  picked: File
): Promise<{ imageId: string | null; file: File | null; error: string | null }> {
  try {
    const file = await prepareImage(picked);
    const created = await createQuestionImageUpload(lectureId, file.name, file.size);
    if (created.error || !created.uploadUrl || !created.key || !created.contentType) {
      return { imageId: null, file: null, error: created.error ?? "failed" };
    }
    const put = await fetch(created.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": created.contentType },
      body: file,
    });
    if (!put.ok) return { imageId: null, file: null, error: "failed" };
    const fin = await finalizeQuestionImage(lectureId, created.key);
    if (fin.error || !fin.imageId) return { imageId: null, file: null, error: fin.error ?? "failed" };
    return { imageId: fin.imageId, file, error: null };
  } catch {
    return { imageId: null, file: null, error: "failed" };
  }
}

/**
 * رفع مجموعة صور مع شيت الإكسل (3 في نفس الوقت). بيرجّع { اسم الصورة بحروف صغيرة → imageId }.
 * لو أي صورة فشلت بنمسح اللي اترفع ونرجّع خطأ.
 */
export async function uploadSheetImages(
  lectureId: string,
  files: File[],
  onProgress?: (done: number, total: number) => void
): Promise<{ map: Record<string, string>; error: string | null }> {
  if (files.length > 100) return { map: {}, error: "أقصى عدد صور في المرة الواحدة 100" };

  const seen = new Set<string>();
  for (const f of files) {
    const key = f.name.toLowerCase();
    if (seen.has(key)) return { map: {}, error: `اسم الصورة متكرر: ${f.name}` };
    seen.add(key);
  }

  const map: Record<string, string> = {};
  const queue = [...files];
  let failure: string | null = null;
  let done = 0;

  async function worker() {
    while (queue.length > 0 && !failure) {
      const f = queue.shift()!;
      const res = await uploadQuestionImage(lectureId, f);
      if (res.error || !res.imageId) {
        failure = `${f.name}: ${res.error && res.error !== "failed" ? res.error : "تعذر رفع الصورة"}`;
        return;
      }
      map[f.name.toLowerCase()] = res.imageId;
      done += 1;
      onProgress?.(done, files.length);
    }
  }
  await Promise.all([worker(), worker(), worker()]);

  if (failure) {
    const ids = Object.values(map);
    if (ids.length > 0) await discardQuestionImages(ids);
    return { map: {}, error: failure };
  }
  return { map, error: null };
}

export function QuestionImagePicker({
  lectureId,
  imageId,
  onChange,
  session,
  label,
  compact = false,
}: {
  lectureId: string;
  imageId: string | null;
  onChange: (imageId: string | null) => void;
  session: ImageSession;
  label?: string;
  compact?: boolean;
}) {
  const { locale } = useLocale();
  const t = TXT[locale === "ar" ? "ar" : "en"];
  const inputRef = useRef<HTMLInputElement>(null);
  const localPreview = useRef<{ id: string; url: string } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // المعاينة: صورة لسه مرفوعة في الجلسة دي = رابط محلي، غير كده بنجيب رابط مؤقت من R2
  useEffect(() => {
    let cancelled = false;
    if (!imageId) {
      setUrl(null);
      return;
    }
    if (localPreview.current?.id === imageId) {
      setUrl(localPreview.current.url);
      return;
    }
    getQuestionImageUrls([imageId]).then((map) => {
      if (!cancelled) setUrl(map[imageId] ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [imageId]);

  function dropCurrent() {
    // لو الصورة الحالية اترفعت في الفورم ده وما اتحفظتش، نمسحها فورًا
    if (imageId && session.current.has(imageId)) {
      session.current.delete(imageId);
      void discardQuestionImages([imageId]);
    }
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;

    setError(null);
    setBusy(true);
    const res = await uploadQuestionImage(lectureId, picked);
    setBusy(false);
    if (res.error || !res.imageId || !res.file) {
      setError(res.error && res.error !== "failed" ? res.error : t.failed);
      return;
    }

    dropCurrent();
    session.current.add(res.imageId);
    localPreview.current = { id: res.imageId, url: URL.createObjectURL(res.file) };
    onChange(res.imageId);
  }

  function handleRemove() {
    dropCurrent();
    setError(null);
    onChange(null);
  }

  return (
    <div className="flex flex-col gap-1">
      <input
        ref={inputRef}
        type="file"
        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleFile}
      />
      {imageId ? (
        <div className="flex items-center gap-2">
          {url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={url}
              alt=""
              className={`${compact ? "h-9" : "h-16"} w-auto max-w-[8rem] rounded-md border border-[var(--glass-border)] bg-white object-contain`}
            />
          ) : (
            <Loader2 size={14} className="animate-spin text-[var(--text-muted)]" />
          )}
          <button
            type="button"
            onClick={handleRemove}
            title={t.remove}
            className="p-1.5 rounded-md text-[var(--danger)] hover:bg-[var(--danger)]/10 transition shrink-0"
          >
            <X size={13} />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          title={label ?? t.add}
          className={`flex items-center gap-1.5 self-start rounded-lg border border-dashed border-[var(--glass-border)] text-[var(--text-secondary)] hover:border-[var(--ice-300)] hover:text-[var(--ice-300)] transition disabled:opacity-60 ${
            compact ? "p-1.5" : "px-3 py-1.5 text-xs"
          }`}
        >
          {busy ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />}
          {!compact && <span>{busy ? t.uploading : label ?? t.add}</span>}
        </button>
      )}
      {error && <p className="text-[11px] text-[var(--danger)]">{error}</p>}
    </div>
  );
}
