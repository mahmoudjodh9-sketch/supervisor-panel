"use client";

import { useMemo, useState, useTransition } from "react";
import {
  UserCog,
  Plus,
  Search,
  Copy,
  Check,
  Pencil,
  Power,
  X,
  Tv,
  RefreshCw,
  User,
} from "lucide-react";
import { useLocale } from "@/contexts/LocaleContext";
import { AppShell } from "@/components/AppShell";
import { createSupervisor, updateSupervisor, toggleSupervisorStatus } from "@/app/supervisors/actions";
import type { ChannelOption, Supervisor } from "@/lib/supervisors";
import AvatarCropModal from "@/components/AvatarCropModal";
import { COUNTRIES, buildInternational, splitInternational } from "@/lib/countries";

function randomPassword(length = 10) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < length; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function SupervisorsClient({
  initialSupervisors,
  channelOptions,
  loadError,
}: {
  initialSupervisors: Supervisor[];
  channelOptions: ChannelOption[];
  loadError: string | null;
}) {
  const { t, locale } = useLocale();
  const [supervisors, setSupervisors] = useState(initialSupervisors);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supervisor | null>(null);
  const [isPending, startTransition] = useTransition();
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return supervisors;
    return supervisors.filter(
      (s) => s.name.toLowerCase().includes(q) || s.username.toLowerCase().includes(q)
    );
  }, [search, supervisors]);

  function openAddModal() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEditModal(s: Supervisor) {
    setEditing(s);
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditing(null);
  }

  function handleToggleStatus(s: Supervisor) {
    setPendingStatusId(s.id);
    startTransition(async () => {
      const res = await toggleSupervisorStatus(s.id, s.status);
      if (!res.error) {
        setSupervisors((prev) =>
          prev.map((x) =>
            x.id === s.id ? { ...x, status: x.status === "active" ? "inactive" : "active" } : x
          )
        );
      }
      setPendingStatusId(null);
    });
  }

  const dateFormatter = new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  return (
    <AppShell>
      <div className="flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold accent-gradient-text">{t.supervisors.title}</h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">{t.supervisors.subtitle}</p>
          </div>
          <button
            onClick={openAddModal}
            className="accent-gradient flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-frost)] transition hover:brightness-110 w-fit"
          >
            <Plus size={18} />
            {t.supervisors.addButton}
          </button>
        </div>

        {loadError && (
          <div className="glass-panel rounded-2xl p-4 text-sm text-[var(--danger)] border-[var(--danger)]/40">
            {t.supervisors.loadError}: {loadError}
          </div>
        )}

        <div className="relative w-full sm:w-80">
          <Search
            size={16}
            className="absolute top-1/2 -translate-y-1/2 text-[var(--text-muted)] start-3"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.supervisors.searchPlaceholder}
            className="w-full rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)] ps-9 pe-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--ice-300)] transition"
          />
        </div>

        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--glass-border)] text-start text-xs text-[var(--text-muted)]">
                  <th className="px-4 py-3 font-medium text-start">{t.supervisors.colName}</th>
                  <th className="px-4 py-3 font-medium text-start">{t.supervisors.colUsername}</th>
                  <th className="px-4 py-3 font-medium text-start">{t.supervisors.colChannels}</th>
                  <th className="px-4 py-3 font-medium text-start">{t.supervisors.colStatus}</th>
                  <th className="px-4 py-3 font-medium text-start">{t.supervisors.colCreatedAt}</th>
                  <th className="px-4 py-3 font-medium text-start">{t.supervisors.colLastLogin}</th>
                  <th className="px-4 py-3 font-medium text-start">{t.supervisors.colActions}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[var(--text-muted)]">
                      {t.supervisors.empty}
                    </td>
                  </tr>
                )}
                {filtered.map((s) => {
                  return (
                    <tr
                      key={s.id}
                      className="border-b border-[var(--glass-border)] last:border-0 hover:bg-[var(--glass-highlight)] transition"
                    >
                      <td className="px-4 py-3 font-medium whitespace-nowrap">
                        <span className="flex items-center gap-2">
                          {s.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={s.avatarUrl} alt="" className="h-7 w-7 rounded-full object-cover" />
                          ) : (
                            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--glass-highlight)] text-[var(--text-muted)]">
                              <User size={14} />
                            </span>
                          )}
                          {s.name}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)] whitespace-nowrap">
                        {s.username}
                      </td>
                      <td className="px-4 py-3">
                        {s.channels.length === 0 ? (
                          <span className="text-xs text-[var(--text-muted)]">
                            {t.supervisors.noChannels}
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1 max-w-[220px]">
                            {s.channels.map((c) => (
                              <span
                                key={c.id}
                                className="flex items-center gap-1 rounded-full bg-[var(--glass-highlight)] border border-[var(--glass-border)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                              >
                                <Tv size={10} />
                                {c.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => handleToggleStatus(s)}
                          disabled={isPending && pendingStatusId === s.id}
                          className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-60 ${
                            s.status === "active"
                              ? "bg-[var(--success)]/15 text-[var(--success)]"
                              : "bg-[var(--danger)]/15 text-[var(--danger)]"
                          }`}
                          title={s.status === "active" ? t.supervisors.deactivate : t.supervisors.activate}
                        >
                          {isPending && pendingStatusId === s.id ? (
                            <RefreshCw size={12} className="animate-spin" />
                          ) : (
                            <Power size={12} />
                          )}
                          {s.status === "active" ? t.supervisors.statusActive : t.supervisors.statusInactive}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-[var(--text-muted)] whitespace-nowrap text-xs">
                        {dateFormatter.format(new Date(s.created_at))}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-muted)] whitespace-nowrap text-xs">
                        {s.last_login ? dateFormatter.format(new Date(s.last_login)) : t.supervisors.never}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => openEditModal(s)}
                          className="flex items-center gap-1.5 rounded-lg border border-[var(--glass-border)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--ice-300)] hover:text-[var(--ice-300)] transition"
                        >
                          <Pencil size={13} />
                          {t.supervisors.edit}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {modalOpen && (
        <SupervisorModal
          editing={editing}
          channelOptions={channelOptions}
          onClose={closeModal}
          onSaved={(saved) => {
            setSupervisors((prev) => {
              const exists = prev.some((p) => p.id === saved.id);
              if (exists) return prev.map((p) => (p.id === saved.id ? saved : p));
              return [saved, ...prev];
            });
            closeModal();
          }}
        />
      )}
    </AppShell>
  );
}

function SupervisorModal({
  editing,
  channelOptions,
  onClose,
  onSaved,
}: {
  editing: Supervisor | null;
  channelOptions: ChannelOption[];
  onClose: () => void;
  onSaved: (s: Supervisor) => void;
}) {
  const { t, locale } = useLocale();
  const [name, setName] = useState(editing?.name ?? "");
  const [username, setUsername] = useState(editing?.username ?? "");
  const [password, setPassword] = useState("");
  const initialPhone = splitInternational(editing?.whatsappNumber ?? "");
  const [dial, setDial] = useState(initialPhone.dial);
  const [localNumber, setLocalNumber] = useState(initialPhone.local);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(editing?.avatarUrl ?? null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [selectedChannels, setSelectedChannels] = useState<Set<string>>(
    new Set(editing?.channels.map((c) => c.id) ?? [])
  );
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pendingSaved, setPendingSaved] = useState<Supervisor | null>(null);

  const levelsWithChannels = useMemo(() => {
    const levels = Array.from(new Set(channelOptions.map((c) => c.levelNumber))).sort(
      (a, b) => a - b
    );
    return levels.map((levelNumber) => ({
      levelNumber,
      label: t.content.levelLabels[levelNumber - 1] ?? `${levelNumber}`,
      channels: channelOptions.filter((c) => c.levelNumber === levelNumber),
    }));
  }, [channelOptions, t]);

  const [activeLevel, setActiveLevel] = useState<number | null>(() => {
    const firstSelectedChannel = channelOptions.find((c) =>
      (editing?.channels.map((ch) => ch.id) ?? []).includes(c.id)
    );
    return firstSelectedChannel?.levelNumber ?? levelsWithChannels[0]?.levelNumber ?? null;
  });

  function toggleChannel(id: string) {
    setSelectedChannels((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError(t.supervisors.nameRequired);
    if (!username.trim()) return setError(t.supervisors.usernameRequired);
    const whatsappNumber = buildInternational(dial, localNumber);
    if (whatsappNumber) {
      const digits = whatsappNumber.replace(/\D/g, "");
      if (digits.length < 8 || digits.length > 15) return setError(t.supervisors.whatsappInvalid);
    }
    setError(null);

    const formData = new FormData();
    if (editing) formData.set("id", editing.id);
    formData.set("name", name.trim());
    formData.set("username", username.trim());
    formData.set("password", password.trim());
    formData.set("whatsappNumber", whatsappNumber);
    if (avatarFile) formData.set("avatar", avatarFile);
    if (removeAvatar && !avatarFile) formData.set("removeAvatar", "1");
    selectedChannels.forEach((id) => formData.append("channelIds", id));

    startTransition(async () => {
      const res = editing ? await updateSupervisor(formData) : await createSupervisor(formData);
      if (res.error) {
        setError(res.error);
        return;
      }
      const chosenChannels = channelOptions.filter((c) => selectedChannels.has(c.id));
      const saved: Supervisor = {
        id: editing?.id ?? crypto.randomUUID(),
        name: name.trim(),
        username: username.trim(),
        whatsappNumber: whatsappNumber || null,
        avatarUrl:
          res.avatarUrl !== undefined ? res.avatarUrl : removeAvatar ? null : editing?.avatarUrl ?? null,
        status: editing?.status ?? "active",
        created_at: editing?.created_at ?? new Date().toISOString(),
        last_login: editing?.last_login ?? null,
        channels: chosenChannels.map((c) => ({ id: c.id, name: c.name })),
      };

      if (res.password) {
        // New or changed password — show it once so it can be copied/sent, then close on acknowledgement.
        setPendingSaved(saved);
        setRevealedPassword(res.password);
      } else {
        onSaved(saved);
      }
    });
  }

  function handleAcknowledgeReveal() {
    if (pendingSaved) onSaved(pendingSaved);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="glass-panel-strong w-full max-w-lg rounded-2xl p-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <UserCog size={18} className="text-[var(--ice-300)]" />
            <h2 className="font-semibold text-base">
              {editing ? t.supervisors.modalEditTitle : t.supervisors.modalAddTitle}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--glass-highlight)] transition"
          >
            <X size={18} />
          </button>
        </div>

        {revealedPassword ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-[var(--text-secondary)]">
              {t.supervisors.passwordRevealHint}
            </p>
            <div className="flex items-center gap-2 rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)] px-3 py-2.5">
              <span dir="ltr" className="flex-1 font-mono text-sm tracking-wide">
                {revealedPassword}
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(revealedPassword);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  } catch {
                    // clipboard API unavailable — silently ignore
                  }
                }}
                title={t.supervisors.copy}
                className="p-1.5 rounded-md text-[var(--text-muted)] hover:text-[var(--ice-300)] hover:bg-[var(--glass-highlight)] transition"
              >
                {copied ? <Check size={16} className="text-[var(--success)]" /> : <Copy size={16} />}
              </button>
            </div>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={handleAcknowledgeReveal}
                className="accent-gradient rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-frost)] transition hover:brightness-110"
              >
                {t.supervisors.passwordRevealDone}
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <label className="relative h-16 w-16 shrink-0 cursor-pointer overflow-hidden rounded-full border border-[var(--glass-border)] flex items-center justify-center text-[var(--text-muted)] hover:border-[var(--ice-300)] transition">
              {avatarPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarPreview} alt="" className="h-full w-full object-cover" />
              ) : (
                <User size={26} />
              )}
              <input
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) setCropSrc(URL.createObjectURL(file));
                }}
              />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-xs text-[var(--text-muted)]">{t.supervisors.fieldPhoto}</span>
              {avatarPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarPreview(null);
                    setAvatarFile(null);
                    setRemoveAvatar(true);
                  }}
                  className="text-start text-xs text-[var(--danger)] hover:underline"
                >
                  {t.supervisors.removePhoto}
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-[var(--text-muted)]">{t.supervisors.fieldName}</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)] px-3 py-2.5 text-sm outline-none focus:border-[var(--ice-300)] transition"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-[var(--text-muted)]">{t.supervisors.fieldUsername}</label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)] px-3 py-2.5 text-sm outline-none focus:border-[var(--ice-300)] transition"
              dir="ltr"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-[var(--text-muted)]">{t.supervisors.fieldPassword}</label>
            <div className="flex gap-2">
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={editing ? "••••••••" : ""}
                className="flex-1 rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)] px-3 py-2.5 text-sm outline-none focus:border-[var(--ice-300)] transition font-mono"
                dir="ltr"
              />
              <button
                type="button"
                onClick={() => setPassword(randomPassword())}
                title={t.supervisors.generatePassword}
                className="flex items-center gap-1.5 rounded-xl border border-[var(--glass-border)] px-3 text-xs text-[var(--text-secondary)] hover:border-[var(--ice-300)] hover:text-[var(--ice-300)] transition"
              >
                <RefreshCw size={14} />
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              {editing ? t.supervisors.fieldPasswordHintEdit : t.supervisors.fieldPasswordHintAdd}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-[var(--text-muted)]">{t.supervisors.fieldWhatsapp}</label>
            <div className="flex items-center gap-2" dir="ltr">
              <select
                value={dial}
                onChange={(e) => setDial(e.target.value)}
                className="w-36 shrink-0 rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)] px-2 py-2.5 text-xs outline-none focus:border-[var(--ice-300)] transition"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.dial} value={c.dial}>
                    +{c.dial} {locale === "ar" ? c.ar : c.en}
                  </option>
                ))}
                {!COUNTRIES.some((c) => c.dial === dial) && <option value={dial}>+{dial}</option>}
              </select>
              <input
                value={localNumber}
                onChange={(e) => setLocalNumber(e.target.value)}
                placeholder={t.supervisors.whatsappLocalPlaceholder}
                inputMode="tel"
                className="flex-1 min-w-0 rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)] px-3 py-2.5 text-sm font-mono outline-none focus:border-[var(--ice-300)] transition"
              />
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">{t.supervisors.whatsappHint}</p>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-[var(--text-muted)]">{t.supervisors.fieldChannels}</label>
            <p className="text-[11px] text-[var(--text-muted)] -mt-1 mb-1">{t.supervisors.channelsHint}</p>
            {levelsWithChannels.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">{t.supervisors.noChannelsAvailable}</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {levelsWithChannels.map((lvl) => {
                    const selectedCountInLevel = lvl.channels.filter((c) =>
                      selectedChannels.has(c.id)
                    ).length;
                    const isActive = activeLevel === lvl.levelNumber;
                    return (
                      <button
                        type="button"
                        key={lvl.levelNumber}
                        onClick={() => setActiveLevel(lvl.levelNumber)}
                        className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                          isActive
                            ? "accent-gradient text-white border-transparent"
                            : "border-[var(--glass-border)] text-[var(--text-secondary)] hover:border-[var(--ice-300)]/60"
                        }`}
                      >
                        {lvl.label}
                        {selectedCountInLevel > 0 && (
                          <span
                            className={`flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] ${
                              isActive
                                ? "bg-white/25"
                                : "bg-[var(--ice-300)]/20 text-[var(--ice-300)]"
                            }`}
                          >
                            {selectedCountInLevel}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-2 mt-2 rounded-xl bg-[var(--glass-bg)] border border-[var(--glass-border)]">
                  {(levelsWithChannels.find((lvl) => lvl.levelNumber === activeLevel)?.channels ?? [])
                    .length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)] px-1 py-1">
                      {t.supervisors.noChannelsAvailable}
                    </p>
                  ) : (
                    levelsWithChannels
                      .find((lvl) => lvl.levelNumber === activeLevel)
                      ?.channels.map((c) => {
                        const checked = selectedChannels.has(c.id);
                        return (
                          <button
                            type="button"
                            key={c.id}
                            onClick={() => toggleChannel(c.id)}
                            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                              checked
                                ? "bg-[var(--ice-300)]/20 border-[var(--ice-300)] text-[var(--ice-300)]"
                                : "border-[var(--glass-border)] text-[var(--text-secondary)] hover:border-[var(--ice-300)]/60"
                            }`}
                          >
                            <Tv size={12} />
                            {c.name}
                          </button>
                        );
                      })
                  )}
                </div>
              </>
            )}
          </div>

          {error && <p className="text-xs text-[var(--danger)]">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
            >
              {t.supervisors.cancel}
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="accent-gradient rounded-xl px-5 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-frost)] transition hover:brightness-110 disabled:opacity-60"
            >
              {isPending ? t.supervisors.saving : t.supervisors.save}
            </button>
          </div>
        </form>
        )}
      </div>
      {cropSrc && (
        <AvatarCropModal
          imageSrc={cropSrc}
          saving={false}
          onCancel={() => setCropSrc(null)}
          onSave={(blob) => {
            const file = new File([blob], "supervisor.jpg", { type: blob.type || "image/jpeg" });
            setAvatarFile(file);
            setAvatarPreview(URL.createObjectURL(file));
            setRemoveAvatar(false);
            setCropSrc(null);
          }}
        />
      )}
    </div>
  );
}
