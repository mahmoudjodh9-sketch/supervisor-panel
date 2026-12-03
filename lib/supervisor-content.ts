import { createServerClient } from "@/lib/supabase/server";
import { getChannels, type ChannelRow } from "@/lib/channels";
import { getSimpleCourseOptions, type SimpleCourseOption } from "@/lib/courses";

/** All channels assigned to this supervisor (across all levels). */
export async function getMyChannels(
  supervisorId: string
): Promise<{ channels: ChannelRow[]; error: string | null }> {
  const { channels, error } = await getChannels();
  if (error) return { channels: [], error };
  return { channels: channels.filter((c) => c.supervisorIds.includes(supervisorId)), error: null };
}

/** Distinct level numbers (1-4) where this supervisor has at least one channel. */
export async function getMyLevels(supervisorId: string): Promise<number[]> {
  const { channels } = await getMyChannels(supervisorId);
  return Array.from(new Set(channels.map((c) => c.levelNumber))).sort((a, b) => a - b);
}

/** Course options (for the level→channel→course picker) limited to this supervisor's own channels. */
export async function getMyCourseOptions(supervisorId: string): Promise<SimpleCourseOption[]> {
  const [allCourses, { channels }] = await Promise.all([
    getSimpleCourseOptions(),
    getMyChannels(supervisorId),
  ]);
  const myChannelIds = new Set(channels.map((c) => c.id));
  return allCourses.filter((c) => c.channelId && myChannelIds.has(c.channelId));
}

/** True if this channel belongs to this supervisor. */
export async function ownsChannel(supervisorId: string, channelId: string): Promise<boolean> {
  const supabase = createServerClient();
  const { data } = await supabase
    .from("channel_supervisors")
    .select("channel_id")
    .eq("channel_id", channelId)
    .eq("supervisor_id", supervisorId)
    .maybeSingle();
  return !!data;
}

/** True if the course's channel belongs to this supervisor. */
export async function ownsCourse(supervisorId: string, courseId: string): Promise<boolean> {
  const supabase = createServerClient();
  const { data } = await supabase
    .from("courses")
    .select("channel_id")
    .eq("id", courseId)
    .maybeSingle();
  if (!data?.channel_id) return false;
  return ownsChannel(supervisorId, data.channel_id);
}

/** True if the lecture's course's channel belongs to this supervisor. */
export async function ownsLecture(supervisorId: string, lectureId: string): Promise<boolean> {
  const supabase = createServerClient();
  const { data } = await supabase
    .from("lectures")
    .select("course_id")
    .eq("id", lectureId)
    .maybeSingle();
  if (!data?.course_id) return false;
  return ownsCourse(supervisorId, data.course_id);
}
