"use client";

import { ImagePlus, X } from "lucide-react";
import { useLocale } from "@/contexts/LocaleContext";

// اختيار صور (اختياري) بتترفع مع شيت الإكسل. الشيت بيشاور عليها بأسماء الملفات.
// 𝓐𝓑𝓞 𝓖𝓞𝓓𝓐𝓐

const TXT = {
  ar: {
    choose: "صور الأسئلة (اختياري)",
    selected: "صورة مختارة",
    clear: "مسح الاختيار",
    hintQuiz:
      "اكتب اسم الصورة في الشيت في الأعمدة: question_image و explanation_image و option_1_image لحد option_4_image. سيب الخلية فاضية لو مفيش صورة.",
    hintBank:
      "اكتب اسم الصورة في الشيت في الأعمدة: question_image و answer_image و explanation_image و option_1_image لحد option_4_image. سيب الخلية فاضية لو مفيش صورة.",
  },
  en: {
    choose: "Question images (optional)",
    selected: "images selected",
    clear: "Clear selection",
    hintQuiz:
      "Put the image file name in the sheet columns: question_image, explanation_image, option_1_image … option_4_image. Leave the cell empty if there is no image.",
    hintBank:
      "Put the image file name in the sheet columns: question_image, answer_image, explanation_image, option_1_image … option_4_image. Leave the cell empty if there is no image.",
  },
} as const;

export function SheetImagesInput({
  files,
  onChange,
  disabled,
  withAnswerImage = false,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  withAnswerImage?: boolean;
}) {
  const { locale } = useLocale();
  const t = TXT[locale === "ar" ? "ar" : "en"];

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <label
          className={`flex-1 cursor-pointer rounded-xl border border-dashed border-[var(--glass-border)] px-3 py-3 text-xs text-[var(--text-secondary)] hover:border-[var(--ice-300)] transition text-center flex items-center justify-center gap-1.5 ${
            disabled ? "opacity-60 pointer-events-none" : ""
          }`}
        >
          <ImagePlus size={14} />
          {files.length > 0 ? `${files.length} ${t.selected}` : t.choose}
          <input
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (picked.length > 0) onChange(picked);
            }}
          />
        </label>
        {files.length > 0 && !disabled && (
          <button
            type="button"
            onClick={() => onChange([])}
            title={t.clear}
            className="p-1.5 rounded-md text-[var(--danger)] hover:bg-[var(--danger)]/10 transition shrink-0"
          >
            <X size={14} />
          </button>
        )}
      </div>
      {files.length > 0 && (
        <p className="text-[11px] text-[var(--text-muted)] break-all" dir="ltr">
          {files.map((f) => f.name).join(", ")}
        </p>
      )}
      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
        {withAnswerImage ? t.hintBank : t.hintQuiz}
      </p>
    </div>
  );
}
