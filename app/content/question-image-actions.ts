"use server";

// رفع/معاينة/مسح صور الأسئلة (كويز + بنك). الصورة بتتخزن على حساب R2 بتاع قناة المحاضرة.
// فحص الصلاحية: المشرف لازم يكون مالك المحاضرة (في كل عملية، وللصور بمحاضرتها).
// 𝓐𝓑𝓞 𝓖𝓞𝓓𝓐𝓐
import { randomUUID } from "crypto";
import { PutObjectCommand, HeadObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createServerClient } from "@/lib/supabase/server";
import { getSupervisorId } from "@/lib/supervisor-auth";
import { ownsLecture } from "@/lib/supervisor-content";
import { getLectureR2Context, makeR2Client } from "@/lib/recordings-storage";
import {
  MAX_QUESTION_IMAGE_BYTES,
  QUESTION_IMAGE_TYPES,
  deleteUnreferencedImages,
  getR2Handles,
} from "@/lib/question-images";

async function checkLecture(lectureId: string): Promise<string | null> {
  const supervisorId = await getSupervisorId();
  if (!supervisorId) return "غير مصرّح";
  if (!lectureId) return "المحاضرة مطلوبة";
  const owned = await ownsLecture(supervisorId, lectureId);
  return owned ? null : "غير مصرّح";
}

/** من قايمة صور: اللي محاضراتها بتاعة المشرف ده بس */
async function filterOwnedImageIds(imageIds: string[]): Promise<string[]> {
  const ids = Array.from(new Set(imageIds.filter(Boolean)));
  if (ids.length === 0) return [];
  const supervisorId = await getSupervisorId();
  if (!supervisorId) return [];

  const supabase = createServerClient();
  const { data } = await supabase.from("question_images").select("id, lecture_id").in("id", ids);
  const rows = (data ?? []) as { id: string; lecture_id: string }[];

  const ownedLecture = new Map<string, boolean>();
  for (const lectureId of Array.from(new Set(rows.map((r) => r.lecture_id)))) {
    ownedLecture.set(lectureId, await ownsLecture(supervisorId, lectureId));
  }
  return rows.filter((r) => ownedLecture.get(r.lecture_id)).map((r) => r.id);
}

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot === -1 ? "" : fileName.slice(dot + 1).toLowerCase();
}

/** الخطوة 1: رابط رفع مؤقت (ساعة) مباشر من المتصفح لـR2 */
export async function createQuestionImageUpload(
  lectureId: string,
  fileName: string,
  sizeBytes: number
): Promise<{ uploadUrl: string | null; key: string | null; contentType: string | null; error: string | null }> {
  const fail = (error: string) => ({ uploadUrl: null, key: null, contentType: null, error });

  const denied = await checkLecture(lectureId);
  if (denied) return fail(denied);
  const ext = extensionOf(fileName);
  const contentType = QUESTION_IMAGE_TYPES[ext];
  if (!contentType) return fail("نوع الصورة غير مدعوم (png, jpg, webp)");
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return fail("الصورة فاضية");
  if (sizeBytes > MAX_QUESTION_IMAGE_BYTES) return fail("حجم الصورة أكبر من 5MB");

  const { ctx, error } = await getLectureR2Context(lectureId);
  if (error || !ctx) return fail(error ?? "تعذر تجهيز الرفع");

  const key = `question-images/${ctx.courseId}/${lectureId}/${randomUUID()}.${ext}`;
  const client = makeR2Client(ctx);
  const uploadUrl = await getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: ctx.bucketName, Key: key, ContentType: contentType }),
    { expiresIn: 3600 }
  );
  return { uploadUrl, key, contentType, error: null };
}

/** الخطوة 2: بنتأكد إن الملف اترفع، ونسجّله في question_images */
export async function finalizeQuestionImage(
  lectureId: string,
  key: string
): Promise<{ imageId: string | null; error: string | null }> {
  const denied = await checkLecture(lectureId);
  if (denied) return { imageId: null, error: denied };

  const { ctx, error: ctxError } = await getLectureR2Context(lectureId);
  if (ctxError || !ctx) return { imageId: null, error: ctxError };

  // المفتاح لازم يكون جوه مسار المحاضرة دي بالظبط (منع ربط ملف تاني)
  if (!key.startsWith(`question-images/${ctx.courseId}/${lectureId}/`)) {
    return { imageId: null, error: "مفتاح الصورة غير صالح" };
  }

  const client = makeR2Client(ctx);
  let sizeBytes: number | null = null;
  let mimeType: string | null = null;
  try {
    const head = await client.send(new HeadObjectCommand({ Bucket: ctx.bucketName, Key: key }));
    sizeBytes = head.ContentLength ?? null;
    mimeType = head.ContentType ?? null;
  } catch {
    return { imageId: null, error: "الصورة مش موجودة على R2 — الرفع ما اكتملش" };
  }

  const supabase = createServerClient();
  const { data, error } = await supabase
    .from("question_images")
    .insert({
      lecture_id: lectureId,
      r2_account_id: ctx.r2AccountRowId,
      r2_key: key,
      mime_type: mimeType,
      size_bytes: sizeBytes,
    })
    .select("id")
    .single();
  if (error || !data) return { imageId: null, error: error?.message ?? "تعذر حفظ الصورة" };

  return { imageId: data.id as string, error: null };
}

/** مسح صور اترفعت في الفورم وما اتحفظتش (بيسيب أي صورة لسه مربوطة بسؤال) */
export async function discardQuestionImages(imageIds: string[]): Promise<{ error: string | null }> {
  await deleteUnreferencedImages(await filterOwnedImageIds(imageIds));
  return { error: null };
}

/** روابط معاينة مؤقتة (ساعة) لصور موجودة: { imageId: url } */
export async function getQuestionImageUrls(imageIds: string[]): Promise<Record<string, string>> {
  const ids = await filterOwnedImageIds(imageIds);
  if (ids.length === 0) return {};

  const supabase = createServerClient();
  const { data } = await supabase.from("question_images").select("id, r2_account_id, r2_key").in("id", ids);
  const rows = (data ?? []) as { id: string; r2_account_id: string | null; r2_key: string }[];

  const handles = await getR2Handles(rows.map((r) => r.r2_account_id).filter((x): x is string => !!x));
  const out: Record<string, string> = {};
  await Promise.all(
    rows.map(async (r) => {
      const h = r.r2_account_id ? handles.get(r.r2_account_id) : undefined;
      if (!h) return;
      try {
        out[r.id] = await getSignedUrl(h.client, new GetObjectCommand({ Bucket: h.bucket, Key: r.r2_key }), {
          expiresIn: 3600,
        });
      } catch {
        // نتجاهل صورة واحدة فشلت
      }
    })
  );
  return out;
}
