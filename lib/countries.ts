// 𝓐𝓑𝓞 𝓖𝓞𝓓𝓐𝓐 — أكواد الدول لأرقام واتساب
export interface Country {
  dial: string;
  ar: string;
  en: string;
}

export const DEFAULT_DIAL = "20";

export const COUNTRIES: Country[] = [
  { dial: "20", ar: "مصر", en: "Egypt" },
  { dial: "966", ar: "السعودية", en: "Saudi Arabia" },
  { dial: "971", ar: "الإمارات", en: "UAE" },
  { dial: "965", ar: "الكويت", en: "Kuwait" },
  { dial: "974", ar: "قطر", en: "Qatar" },
  { dial: "973", ar: "البحرين", en: "Bahrain" },
  { dial: "968", ar: "عُمان", en: "Oman" },
  { dial: "962", ar: "الأردن", en: "Jordan" },
  { dial: "961", ar: "لبنان", en: "Lebanon" },
  { dial: "963", ar: "سوريا", en: "Syria" },
  { dial: "964", ar: "العراق", en: "Iraq" },
  { dial: "967", ar: "اليمن", en: "Yemen" },
  { dial: "970", ar: "فلسطين", en: "Palestine" },
  { dial: "218", ar: "ليبيا", en: "Libya" },
  { dial: "249", ar: "السودان", en: "Sudan" },
  { dial: "216", ar: "تونس", en: "Tunisia" },
  { dial: "213", ar: "الجزائر", en: "Algeria" },
  { dial: "212", ar: "المغرب", en: "Morocco" },
  { dial: "90", ar: "تركيا", en: "Turkey" },
  { dial: "44", ar: "بريطانيا", en: "United Kingdom" },
  { dial: "1", ar: "أمريكا / كندا", en: "USA / Canada" },
  { dial: "49", ar: "ألمانيا", en: "Germany" },
  { dial: "33", ar: "فرنسا", en: "France" },
  { dial: "39", ar: "إيطاليا", en: "Italy" },
];

const BY_LONGEST_DIAL = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);

/** بيفصل رقم محفوظ لكود دولة + الرقم المحلي. الأرقام القديمة (01xxxxxxxxx) بتتعامل كمصرية. */
export function splitInternational(phone: string): { dial: string; local: string } {
  const raw = (phone ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  if (!digits) return { dial: DEFAULT_DIAL, local: "" };

  const international = raw.startsWith("+") || raw.startsWith("00");
  const d = raw.startsWith("00") ? digits.slice(2) : digits;

  if (!international && d.startsWith("0")) {
    return { dial: DEFAULT_DIAL, local: d.replace(/^0+/, "") };
  }

  const match = BY_LONGEST_DIAL.find((c) => d.startsWith(c.dial));
  if (match && (international || d.length > 10)) {
    return { dial: match.dial, local: d.slice(match.dial.length) };
  }
  return { dial: DEFAULT_DIAL, local: d };
}

/** كود الدولة + الرقم المحلي ← رقم دولي بصيغة +201012345678 (بيشيل الصفر الأول). */
export function buildInternational(dial: string, local: string): string {
  const localDigits = local.replace(/\D/g, "").replace(/^0+/, "");
  return localDigits ? `+${dial}${localDigits}` : "";
}
