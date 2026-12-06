"use server";

import { revalidatePath } from "next/cache";
import { createServerClient } from "@/lib/supabase/server";
import {
  getUnlockCodesForCourse,
  getLecturesForCourse,
  type UnlockCodeRow,
  type LectureOption,
} from "@/lib/unlockCodes";

type ActionResult = { error: string | null };

export async function fetchUnlockCodes(
  courseId: string
): Promise<{ codes: UnlockCodeRow[]; error: string | null }> {
  return getUnlockCodesForCourse(courseId);
}

export async function fetchLecturesForCourse(courseId: string): Promise<LectureOption[]> {
  return getLecturesForCourse(courseId);
}

function randomCode(length = 8) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < length; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export async function activateCourseForStudent(
  courseId: string,
  username: string,
  channelPath: string
): Promise<ActionResult> {
  const supabase = createServerClient();

  const cleanUsername = username.trim();
  if (!cleanUsername) return { error: "اسم المستخدم مطلوب" };

  const { data: student, error: studentError } = await supabase
    .from("users")
    .select("id")
    .eq("username", cleanUsername)
    .eq("role", "student")
    .maybeSingle();

  if (studentError) return { error: studentError.message };
  if (!student) return { error: "لا يوجد طالب بهذا الاسم" };

  const { data: existing } = await supabase
    .from("subject_unlocks")
    .select("id")
    .eq("student_id", student.id)
    .eq("course_id", courseId)
    .maybeSingle();

  if (existing) return { error: "الدورة مُفعّلة بالفعل لهذا الطالب" };

  const { error } = await supabase.from("subject_unlocks").insert({
    student_id: student.id,
    course_id: courseId,
    activated_by: "owner",
    unlocked_at: new Date().toISOString(),
  });

  if (error) return { error: error.message };

  revalidatePath(channelPath);
  revalidatePath("/users");
  return { error: null };
}

export type CreateCodeResult = { error: string | null; createdCodes?: string[] };

const MAX_BATCH = 200;

export async function createUnlockCode(formData: FormData, channelPath: string): Promise<CreateCodeResult> {
  const supabase = createServerClient();

  const courseId = String(formData.get("courseId") || "");
  const lectureId = String(formData.get("lectureId") || "").trim() || null;
  const kind = formData.get("kind") === "individual" ? "individual" : "shared";
  const customCode = String(formData.get("code") || "").replace(/\s/g, "").toUpperCase();
  const maxUsesRaw = String(formData.get("maxUses") || "").trim();
  const expiresAtRaw = String(formData.get("expiresAt") || "").trim();
  const batchLabel = String(formData.get("batchLabel") || "").trim() || null;
  const countRaw = Number(formData.get("count") || 1);

  if (!courseId) return { error: "الدورة مطلوبة" };

  if (lectureId) {
    const { data: lecture } = await supabase
      .from("lectures")
      .select("id")
      .eq("id", lectureId)
      .eq("course_id", courseId)
      .maybeSingle();
    if (!lecture) return { error: "المحاضرة دي مش تابعة للدورة دي" };
  }

  const expiresAt = expiresAtRaw ? new Date(expiresAtRaw).toISOString() : null;

  // ---- كود فردي: دفعة أكواد، كل كود استخدام واحد
  if (kind === "individual") {
    if (!Number.isFinite(countRaw) || countRaw < 1 || countRaw > MAX_BATCH) {
      return { error: `عدد الأكواد لازم يكون من 1 إلى ${MAX_BATCH}` };
    }
    const count = Math.floor(countRaw);

    for (let attempt = 0; attempt < 3; attempt++) {
      const codes = new Set<string>();
      while (codes.size < count) codes.add(randomCode());
      const list = Array.from(codes);

      const { error } = await supabase.from("unlock_codes").insert(
        list.map((code) => ({
          code,
          course_id: courseId,
          lecture_id: lectureId,
          kind: "individual",
          batch_label: batchLabel,
          max_uses: 1,
          used_count: 0,
          expires_at: expiresAt,
          is_active: true,
        }))
      );

      if (!error) {
        revalidatePath(channelPath);
        return { error: null, createdCodes: list };
      }
      const duplicate = error.message.includes("duplicate") || error.message.includes("unique");
      if (!duplicate || attempt === 2) return { error: error.message };
    }
    return { error: "تعذر إنشاء الأكواد" };
  }

  // ---- كود موحد: كود واحد لعدد طلاب (حد استخدام اختياري)
  const code = customCode || randomCode();
  const maxUses = maxUsesRaw ? Number(maxUsesRaw) : null;
  if (maxUses !== null && (!Number.isInteger(maxUses) || maxUses < 1)) {
    return { error: "حد الاستخدام لازم يكون رقم أكبر من صفر" };
  }

  const { error } = await supabase.from("unlock_codes").insert({
    code,
    course_id: courseId,
    lecture_id: lectureId,
    kind: "shared",
    batch_label: null,
    max_uses: maxUses,
    used_count: 0,
    expires_at: expiresAt,
    is_active: true,
  });

  if (error) {
    if (error.message.includes("duplicate") || error.message.includes("unique")) {
      return { error: "الكود ده مستخدم بالفعل، جرب كود تاني" };
    }
    return { error: error.message };
  }

  revalidatePath(channelPath);
  return { error: null, createdCodes: [code] };
}

export async function toggleUnlockCodeActive(
  id: string,
  currentActive: boolean,
  channelPath: string
): Promise<ActionResult> {
  const supabase = createServerClient();
  const { error } = await supabase
    .from("unlock_codes")
    .update({ is_active: !currentActive })
    .eq("id", id);
  if (error) return { error: error.message };

  revalidatePath(channelPath);
  return { error: null };
}

export async function deleteUnlockCode(id: string, channelPath: string): Promise<ActionResult> {
  const supabase = createServerClient();
  const { error } = await supabase.from("unlock_codes").delete().eq("id", id);
  if (error) return { error: error.message };

  revalidatePath(channelPath);
  return { error: null };
}
