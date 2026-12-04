// أدوات صور الأسئلة (سيرفر فقط). ملف عادي (مش "use server").
// 𝓐𝓑𝓞 𝓖𝓞𝓓𝓐𝓐
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { createServerClient } from "@/lib/supabase/server";
import { makeR2Client } from "@/lib/recordings-storage";

export const MAX_QUESTION_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB
export const QUESTION_IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/** كل الأعمدة اللي ممكن تشاور على question_images */
const IMAGE_REFERENCES: { table: string; column: string }[] = [
  { table: "quiz_questions", column: "image_id" },
  { table: "quiz_questions", column: "explanation_image_id" },
  { table: "quiz_options", column: "image_id" },
  { table: "question_bank_questions", column: "image_id" },
  { table: "question_bank_questions", column: "answer_image_id" },
  { table: "question_bank_questions", column: "explanation_image_id" },
  { table: "question_bank_options", column: "image_id" },
];

export type R2Handle = { client: ReturnType<typeof makeR2Client>; bucket: string };

/** عملاء R2 لمجموعة حسابات (مفتاحهم id صف الحساب في r2_accounts) */
export async function getR2Handles(accountRowIds: string[]): Promise<Map<string, R2Handle>> {
  const out = new Map<string, R2Handle>();
  const ids = Array.from(new Set(accountRowIds.filter(Boolean)));
  if (ids.length === 0) return out;

  const supabase = createServerClient();
  const { data } = await supabase
    .from("r2_accounts")
    .select("id, account_id, access_key_id, secret_access_key, bucket_name")
    .in("id", ids);
  for (const a of data ?? []) {
    out.set(a.id as string, {
      client: makeR2Client({
        accountId: a.account_id as string,
        accessKeyId: a.access_key_id as string,
        secretAccessKey: a.secret_access_key as string,
      }),
      bucket: a.bucket_name as string,
    });
  }
  return out;
}

/** بيمسح الصور من R2 ومن الجدول (من غير ما يتأكد من الربط — استخدم deleteUnreferencedImages) */
async function deleteImages(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const supabase = createServerClient();
  const { data: rows } = await supabase.from("question_images").select("id, r2_account_id, r2_key").in("id", ids);
  const list = (rows ?? []) as { id: string; r2_account_id: string | null; r2_key: string }[];

  const handles = await getR2Handles(list.map((r) => r.r2_account_id).filter((x): x is string => !!x));
  await Promise.all(
    list.map(async (r) => {
      const h = r.r2_account_id ? handles.get(r.r2_account_id) : undefined;
      if (!h) return;
      try {
        await h.client.send(new DeleteObjectCommand({ Bucket: h.bucket, Key: r.r2_key }));
      } catch {
        // best-effort: الملف ممكن يتمسح يدويًا من Cloudflare
      }
    })
  );

  await supabase.from("question_images").delete().in("id", list.map((r) => r.id));
}

/**
 * بيمسح الصور اللي مفيش أي سؤال أو اختيار شايلها (بما فيهم الأسئلة المؤرشفة اللي لسه بتتراجع).
 * آمن إنك تديه ids فيها صور لسه مستخدمة: هيسيبها.
 */
export async function deleteUnreferencedImages(ids: (string | null | undefined)[]): Promise<void> {
  const unique = Array.from(new Set(ids.filter((x): x is string => !!x)));
  if (unique.length === 0) return;

  const supabase = createServerClient();
  const referenced = new Set<string>();
  await Promise.all(
    IMAGE_REFERENCES.map(async ({ table, column }) => {
      const { data } = await supabase.from(table).select(column).in(column, unique);
      for (const row of (data ?? []) as unknown as Record<string, string | null>[]) {
        const v = row[column];
        if (v) referenced.add(v);
      }
    })
  );

  await deleteImages(unique.filter((id) => !referenced.has(id)));
}

/* ------------------------------------------------------------------ */
/*  ربط أسماء الصور في شيت الإكسل بالصور اللي اترفعت                    */
/* ------------------------------------------------------------------ */

/** اسم الصورة (بحروف صغيرة) → imageId. بيتبعت من المتصفح مع الشيت. */
export type SheetImageMap = Record<string, string>;

function baseName(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * بيتأكد إن كل الصور المبعوتة تابعة للمحاضرة دي (منع الإشارة لصور محاضرة تانية)،
 * وبيبني جدول بحث بالاسم الكامل وبالاسم من غير امتداد (لو الاسم مش متكرر).
 */
export async function buildSheetImageLookup(
  lectureId: string,
  imageMap: SheetImageMap | undefined
): Promise<{ lookup: Map<string, string>; error: string | null }> {
  const lookup = new Map<string, string>();
  const entries = Object.entries(imageMap ?? {});
  if (entries.length === 0) return { lookup, error: null };

  const ids = Array.from(new Set(entries.map(([, id]) => id)));
  const supabase = createServerClient();
  const { data } = await supabase.from("question_images").select("id").eq("lecture_id", lectureId).in("id", ids);
  const valid = new Set(((data ?? []) as { id: string }[]).map((r) => r.id));
  if (ids.some((id) => !valid.has(id))) return { lookup, error: "فيه صور مش تابعة للمحاضرة دي" };

  const baseCount = new Map<string, number>();
  for (const [name] of entries) {
    const b = baseName(name.toLowerCase());
    baseCount.set(b, (baseCount.get(b) ?? 0) + 1);
  }
  for (const [name, id] of entries) {
    const full = name.trim().toLowerCase();
    lookup.set(full, id);
    const b = baseName(full);
    if (baseCount.get(b) === 1) lookup.set(b, id);
  }
  return { lookup, error: null };
}

/** خلية صورة في الشيت → imageId (فاضية = من غير صورة). لو الاسم مش موجود بيرجّع missing. */
export function lookupSheetImage(
  lookup: Map<string, string>,
  cell: unknown
): { imageId: string | null; missing: string | null } {
  const name = String(cell ?? "").trim();
  if (!name) return { imageId: null, missing: null };
  const id = lookup.get(name.toLowerCase());
  return id ? { imageId: id, missing: null } : { imageId: null, missing: name };
}
