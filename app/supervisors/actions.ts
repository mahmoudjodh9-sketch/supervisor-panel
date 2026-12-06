"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { createServerClient } from "@/lib/supabase/server";

type ActionResult = { error: string | null; password?: string; avatarUrl?: string | null };

function randomPassword(length = 10) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

async function assignChannels(
  supabase: ReturnType<typeof createServerClient>,
  supervisorId: string,
  channelIds: string[]
): Promise<string | null> {
  // أكتر من مشرف للقناة: بنضيف القنوات المختارة لهذا المشرف، ونشيله من اللي اتشالت بس.
  // مفيش أي تأثير على المشرفين التانيين في نفس القنوات.
  if (channelIds.length > 0) {
    const { error: assignError } = await supabase
      .from("channel_supervisors")
      .upsert(
        channelIds.map((channel_id) => ({ channel_id, supervisor_id: supervisorId })),
        { onConflict: "channel_id,supervisor_id" }
      );
    if (assignError) return assignError.message;
  }

  let removal = supabase.from("channel_supervisors").delete().eq("supervisor_id", supervisorId);
  if (channelIds.length > 0) removal = removal.not("channel_id", "in", `(${channelIds.join(",")})`);
  const { error: removeError } = await removal;
  if (removeError) return removeError.message;

  return null;
}

function invalidWhatsapp(value: string): boolean {
  if (!value) return false;
  const digits = value.replace(/\D/g, "");
  return digits.length < 8 || digits.length > 15;
}

/** صورة المشرف: ملف جديد (avatar) أو حذف (removeAvatar=1). بيرجّع undefined لو مفيش تغيير. */
async function saveSupervisorAvatar(
  supabase: ReturnType<typeof createServerClient>,
  supervisorId: string,
  formData: FormData
): Promise<{ url: string | null | undefined; error: string | null }> {
  const file = formData.get("avatar");
  if (file instanceof File && file.size > 0) {
    const path = `supervisors/${supervisorId}/${randomUUID()}.jpg`;
    const { error: uploadError } = await supabase.storage
      .from("channel-images")
      .upload(path, file, { upsert: true, contentType: file.type || "image/jpeg" });
    if (uploadError) return { url: undefined, error: uploadError.message };
    const { data } = supabase.storage.from("channel-images").getPublicUrl(path);
    const { error } = await supabase
      .from("supervisors")
      .update({ avatar_url: data.publicUrl })
      .eq("id", supervisorId);
    if (error) return { url: undefined, error: error.message };
    return { url: data.publicUrl, error: null };
  }
  if (formData.get("removeAvatar") === "1") {
    const { error } = await supabase.from("supervisors").update({ avatar_url: null }).eq("id", supervisorId);
    if (error) return { url: undefined, error: error.message };
    return { url: null, error: null };
  }
  return { url: undefined, error: null };
}

export async function createSupervisor(formData: FormData): Promise<ActionResult> {
  const supabase = createServerClient();

  const name = String(formData.get("name") || "").trim();
  const username = String(formData.get("username") || "").trim();
  const rawPassword = String(formData.get("password") || "").trim();
  const password = rawPassword || randomPassword();
  const passwordHash = await bcrypt.hash(password, 10);
  const whatsappNumber = String(formData.get("whatsappNumber") || "").trim();
  const channelIds = formData.getAll("channelIds").map(String);

  if (!name || !username) {
    return { error: "الاسم واسم المستخدم مطلوبان" };
  }
  if (invalidWhatsapp(whatsappNumber)) return { error: "رقم واتساب غير صالح (من 8 إلى 15 رقم)" };

  const { data: supervisor, error } = await supabase
    .from("supervisors")
    .insert({
      name,
      username,
      password_hash: passwordHash,
      whatsapp_number: whatsappNumber || null,
      status: "active",
    })
    .select("id")
    .single();

  if (error) return { error: error.message };

  const assignError = await assignChannels(supabase, supervisor.id, channelIds);
  if (assignError) return { error: assignError };

  const avatar = await saveSupervisorAvatar(supabase, supervisor.id, formData);
  if (avatar.error) return { error: avatar.error };

  revalidatePath("/supervisors");
  return { error: null, password, avatarUrl: avatar.url };
}

export async function updateSupervisor(formData: FormData): Promise<ActionResult> {
  const supabase = createServerClient();

  const id = String(formData.get("id") || "");
  const name = String(formData.get("name") || "").trim();
  const username = String(formData.get("username") || "").trim();
  const rawPassword = String(formData.get("password") || "").trim();
  const whatsappNumber = String(formData.get("whatsappNumber") || "").trim();
  const channelIds = formData.getAll("channelIds").map(String);

  if (!id || !name || !username) {
    return { error: "بيانات غير مكتملة" };
  }
  if (invalidWhatsapp(whatsappNumber)) return { error: "رقم واتساب غير صالح (من 8 إلى 15 رقم)" };

  const updatePayload: Record<string, string | null> = {
    name,
    username,
    whatsapp_number: whatsappNumber || null,
  };
  if (rawPassword) {
    updatePayload.password_hash = await bcrypt.hash(rawPassword, 10);
  }

  const { error } = await supabase.from("supervisors").update(updatePayload).eq("id", id);
  if (error) return { error: error.message };

  const assignError = await assignChannels(supabase, id, channelIds);
  if (assignError) return { error: assignError };

  const avatar = await saveSupervisorAvatar(supabase, id, formData);
  if (avatar.error) return { error: avatar.error };

  revalidatePath("/supervisors");
  return { error: null, password: rawPassword || undefined, avatarUrl: avatar.url };
}

export async function toggleSupervisorStatus(
  id: string,
  currentStatus: "active" | "inactive"
): Promise<ActionResult> {
  const supabase = createServerClient();
  const newStatus = currentStatus === "active" ? "inactive" : "active";

  const { error } = await supabase.from("supervisors").update({ status: newStatus }).eq("id", id);
  if (error) return { error: error.message };

  revalidatePath("/supervisors");
  return { error: null };
}
