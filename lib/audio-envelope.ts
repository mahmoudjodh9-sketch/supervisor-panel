// أدوات "علو الصوت" (envelope): قيمة 0..255 لكل 1/10 ثانية، التطبيق بيستخدمها يحرّك النيون.
// مستخدمة في تحليل ملف مرفوع، وفي التسجيل المباشر بالمايك.

export const ENVELOPE_HZ = 10;
const ENVELOPE_MAX_FILE_BYTES = 60 * 1024 * 1024;
const ENVELOPE_MAX_POINTS = 120_000; // حوالي 3.3 ساعة

/** بيحوّل مستويات RMS (واحد لكل 1/10 ثانية) لـ base64 جاهز للتخزين، أو null لو الصوت صامت. */
export function envelopeFromRms(rms: ArrayLike<number>): string | null {
  const points = rms.length;
  if (points <= 0 || points > ENVELOPE_MAX_POINTS) return null;

  // المرجع = المستوى رقم 95% علشان الصوت العادي يطلع نيون واضح، والصمت يفضل صفر
  const sorted = Float32Array.from(rms as ArrayLike<number>).sort();
  const reference = sorted[Math.min(points - 1, Math.floor(points * 0.95))];
  if (!reference || reference < 1e-4) return null;

  const bytes = new Uint8Array(points);
  for (let i = 0; i < points; i++) {
    let x = rms[i] / reference;
    if (x < 0.04) x = 0; // صمت
    x = Math.pow(Math.min(1, x), 0.7);
    bytes[i] = Math.round(x * 255);
  }

  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

/** بيحلل ملف صوت مرفوع. لو كبير أو المتصفح مقدرش يفكّه بيرجّع null (النيون في التطبيق بيبقى نبض هادي). */
export async function computeEnvelopeFromFile(file: File): Promise<string | null> {
  if (file.size > ENVELOPE_MAX_FILE_BYTES) return null;
  try {
    const w = window as unknown as {
      OfflineAudioContext?: typeof OfflineAudioContext;
      webkitOfflineAudioContext?: typeof OfflineAudioContext;
    };
    const Ctx = w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
    if (!Ctx) return null;

    // نفك الصوت بسرعة عينات واطية (8kHz) علشان الذاكرة، ومحتاجين بس مستوى الصوت
    const ctx = new Ctx(1, 8000, 8000);
    const audioBuffer = await ctx.decodeAudioData(await file.arrayBuffer());

    const sampleRate = audioBuffer.sampleRate;
    const win = Math.max(1, Math.floor(sampleRate / ENVELOPE_HZ));
    const points = Math.ceil(audioBuffer.length / win);
    if (points <= 0 || points > ENVELOPE_MAX_POINTS) return null;

    const rms = new Float32Array(points);
    const channels = audioBuffer.numberOfChannels;
    for (let c = 0; c < channels; c++) {
      const data = audioBuffer.getChannelData(c);
      for (let i = 0; i < points; i++) {
        const start = i * win;
        const end = Math.min(start + win, data.length);
        let sum = 0;
        for (let j = start; j < end; j++) sum += data[j] * data[j];
        rms[i] += sum / Math.max(1, end - start);
      }
    }
    for (let i = 0; i < points; i++) rms[i] = Math.sqrt(rms[i] / channels);

    return envelopeFromRms(rms);
  } catch {
    return null;
  }
}
