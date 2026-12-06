import { createServerClient } from "@/lib/supabase/server";

export interface SupervisorChannel {
  id: string;
  name: string;
}

export interface Supervisor {
  id: string;
  name: string;
  username: string;
  whatsappNumber: string | null;
  avatarUrl: string | null;
  status: "active" | "inactive";
  created_at: string;
  last_login: string | null;
  channels: SupervisorChannel[];
}

export interface ChannelOption {
  id: string;
  name: string;
  supervisorIds: string[];
  levelNumber: number;
}

export async function getSupervisors(): Promise<{
  supervisors: Supervisor[];
  channelOptions: ChannelOption[];
  error: string | null;
}> {
  const supabase = createServerClient();

  const [
    { data: supervisorsData, error: supError },
    { data: channelsData, error: chError },
    { data: linksData, error: linkError },
  ] =
    await Promise.all([
      supabase
        .from("supervisors")
        .select("id, name, username, whatsapp_number, avatar_url, status, created_at, last_login")
        .order("created_at", { ascending: false }),
      supabase
        .from("channels")
        .select("id, name, level_number")
        .order("level_number", { ascending: true })
        .order("name", { ascending: true }),
      supabase.from("channel_supervisors").select("channel_id, supervisor_id"),
    ]);

  if (supError) {
    return { supervisors: [], channelOptions: [], error: supError.message };
  }
  if (chError) {
    return { supervisors: [], channelOptions: [], error: chError.message };
  }

  if (linkError) {
    return { supervisors: [], channelOptions: [], error: linkError.message };
  }

  const supervisorIdsByChannel = new Map<string, string[]>();
  for (const l of linksData ?? []) {
    const row = l as { channel_id: string; supervisor_id: string };
    if (!supervisorIdsByChannel.has(row.channel_id)) supervisorIdsByChannel.set(row.channel_id, []);
    supervisorIdsByChannel.get(row.channel_id)!.push(row.supervisor_id);
  }

  const channelOptions: ChannelOption[] = (channelsData ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    supervisorIds: supervisorIdsByChannel.get(c.id) ?? [],
    levelNumber: c.level_number,
  }));

  const supervisors: Supervisor[] = (supervisorsData ?? []).map((s) => ({
    ...s,
    whatsappNumber: s.whatsapp_number ?? null,
    avatarUrl: s.avatar_url ?? null,
    channels: channelOptions
      .filter((c) => c.supervisorIds.includes(s.id))
      .map((c) => ({ id: c.id, name: c.name })),
  }));

  return { supervisors, channelOptions, error: null };
}
