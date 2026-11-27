// تحويل صوت الميكروفون (Float32) إلى MP3 أثناء التسجيل. ملف عادي بدون أي API للمتصفح.
// السبب: تسجيل المتصفح الافتراضي (WebM) مفيهوش فهرس تقديم، فالتقديم في التطبيق بيفشل.
// MP3 بمعدل ثابت (CBR) بيتقدّم صح في أندرويد وiOS.
import { Mp3Encoder } from "@breezystack/lamejs";

const SUPPORTED_RATES = [44100, 48000];
const KBPS = 64; // كلام ومحاضرات: ~28MB في الساعة

export class Mp3Streamer {
  readonly inputRate: number;
  readonly outputRate: number;
  private encoder: Mp3Encoder;
  private chunks: Uint8Array[] = [];

  constructor(inputRate: number) {
    this.inputRate = inputRate;
    this.outputRate = SUPPORTED_RATES.includes(inputRate) ? inputRate : 44100;
    this.encoder = new Mp3Encoder(1, this.outputRate, KBPS);
  }

  /** ضيف جزء صوت (Float32 من -1 إلى 1، قناة واحدة بمعدل inputRate). */
  push(samples: Float32Array): void {
    let data = samples;
    if (this.inputRate !== this.outputRate) data = this.resample(samples);

    const pcm = new Int16Array(data.length);
    for (let i = 0; i < data.length; i++) {
      const s = Math.max(-1, Math.min(1, data[i]));
      pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    const encoded = this.encoder.encodeBuffer(pcm);
    if (encoded.length > 0) this.chunks.push(new Uint8Array(encoded));
  }

  /** بينهي الترميز ويرجّع ملف الـMP3 كامل. */
  finish(): Uint8Array {
    const tail = this.encoder.flush();
    if (tail.length > 0) this.chunks.push(new Uint8Array(tail));
    const total = this.chunks.reduce((n, c) => n + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of this.chunks) {
      out.set(c, offset);
      offset += c.length;
    }
    this.chunks = [];
    return out;
  }

  // تحويل بسيط لمعدل 44.1kHz لو المتصفح بيدّي معدل غير مدعوم (نادر)
  private resample(input: Float32Array): Float32Array {
    const ratio = this.inputRate / this.outputRate;
    const length = Math.floor(input.length / ratio);
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const a = input[idx];
      const b = idx + 1 < input.length ? input[idx + 1] : a;
      out[i] = a + (b - a) * frac;
    }
    return out;
  }
}
