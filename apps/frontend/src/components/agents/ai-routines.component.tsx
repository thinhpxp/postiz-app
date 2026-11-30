'use client';

import React, { FC, useCallback, useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useDecisionModal } from '@gitroom/frontend/components/layout/new-modal';
import type { BrandMemoryListResponse } from '@gitroom/frontend/components/agents/brand-memory.component';

export type RoutineScheduleType = 'interval' | 'weekly' | 'cron' | 'once';
export type RoutineOutputMode = 'draft_only' | 'notify_only' | 'auto_schedule';

export interface AiRoutineTemplate {
  key: string;
  name: string;
  description: string;
  scheduleType: RoutineScheduleType;
  scheduleConfig: {
    everyHours?: number;
    daysOfWeek?: number[];
    hour?: number;
    minute?: number;
    runAt?: string;
  };
  outputMode: RoutineOutputMode;
  prompt: string;
}

export interface AiRoutineRunItem {
  id: string;
  routineId: string;
  status: string;
  summary?: string | null;
  createdPostIds?: Array<{
    postId: string;
    state?: string;
    previewUrl?: string;
    integrationId?: string;
  }> | null;
  errorMessage?: string | null;
  triggeredBy: string;
  startedAt: string;
  finishedAt?: string | null;
}

export interface AiRoutineItem {
  id: string;
  name: string;
  description?: string | null;
  prompt: string;
  brandId?: string | null;
  brand?: { id: string; name: string; slug: string } | null;
  scheduleType: RoutineScheduleType;
  scheduleConfig?: {
    everyHours?: number;
    daysOfWeek?: number[];
    hour?: number;
    minute?: number;
    runAt?: string;
  } | null;
  cronExpression?: string | null;
  timezone: string;
  outputMode: RoutineOutputMode;
  integrationIds?: string[] | null;
  isActive: boolean;
  lastRunAt?: string | null;
  lastStatus?: string | null;
  lastError?: string | null;
  runs?: AiRoutineRunItem[];
}

interface IntegrationItem {
  id: string;
  name: string;
  providerIdentifier: string;
  disabled?: boolean;
}

const WEEKDAY_OPTIONS = [
  { value: 1, label: 'Mon', labelKey: 'weekday_mon' },
  { value: 2, label: 'Tue', labelKey: 'weekday_tue' },
  { value: 3, label: 'Wed', labelKey: 'weekday_wed' },
  { value: 4, label: 'Thu', labelKey: 'weekday_thu' },
  { value: 5, label: 'Fri', labelKey: 'weekday_fri' },
  { value: 6, label: 'Sat', labelKey: 'weekday_sat' },
  { value: 0, label: 'Sun', labelKey: 'weekday_sun' },
];

const OUTPUT_MODE_META: Record<
  RoutineOutputMode,
  {
    labelKey: string;
    descKey: string;
    label: string;
    desc: string;
    badgeClass: string;
  }
> = {
  draft_only: {
    labelKey: 'ai_routines_mode_draft_only_label',
    descKey: 'ai_routines_mode_draft_only_desc',
    label: 'Create Drafts',
    desc: 'Safe mode: creates posts as Drafts so you review before publishing.',
    badgeClass: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
  },
  notify_only: {
    labelKey: 'ai_routines_mode_notify_only_label',
    descKey: 'ai_routines_mode_notify_only_desc',
    label: 'Notify Only',
    desc: 'Summarizes findings via in-app notification without creating posts.',
    badgeClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  },
  auto_schedule: {
    labelKey: 'ai_routines_mode_auto_schedule_label',
    descKey: 'ai_routines_mode_auto_schedule_desc',
    label: 'Auto Schedule / Publish',
    desc: 'AI automatically invokes scheduling tools on selected channels.',
    badgeClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  },
};

function formatLocalDateTimeInput(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 2 * 3600 * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function describeSchedule(
  r: AiRoutineItem,
  t: (key: string, opts?: any) => string
): string {
  const cfg = r.scheduleConfig || {};
  if (r.scheduleType === 'interval') {
    return t('ai_routines_desc_interval', {
      defaultValue: 'Every {{hours}} hours',
      hours: cfg.everyHours || 24,
    });
  }
  if (r.scheduleType === 'weekly') {
    const days = (cfg.daysOfWeek || [1])
      .map((d) => {
        const opt = WEEKDAY_OPTIONS.find((w) => w.value === d);
        return opt ? t(opt.labelKey, opt.label) : String(d);
      })
      .join(', ');
    const hh = String(cfg.hour ?? 9).padStart(2, '0');
    const mm = String(cfg.minute ?? 0).padStart(2, '0');
    return t('ai_routines_desc_weekly', {
      defaultValue: '{{days}} at {{time}} ({{tz}})',
      days,
      time: `${hh}:${mm}`,
      tz: r.timezone,
    });
  }
  if (r.scheduleType === 'once') {
    return cfg.runAt
      ? t('ai_routines_desc_once', {
          defaultValue: 'Run once: {{date}}',
          date: new Date(cfg.runAt).toLocaleString(),
        })
      : t('ai_routines_desc_once_unscheduled', 'Run once');
  }
  return `Cron: ${r.cronExpression || '* * * * *'} (${r.timezone})`;
}

export const AiRoutinesManager: FC<{ compact?: boolean }> = ({
  compact = false,
}) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const decision = useDecisionModal();

  const browserTz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Ho_Chi_Minh';
    } catch {
      return 'Asia/Ho_Chi_Minh';
    }
  }, []);

  const {
    data,
    mutate,
    isLoading,
  } = useSWR<{ routines: AiRoutineItem[]; templates: AiRoutineTemplate[] }>(
    '/ai-routines',
    async () => {
      const res = await fetch('/ai-routines');
      return res.json();
    }
  );

  const { data: brandData } = useSWR<BrandMemoryListResponse>(
    '/brand-memory',
    async () => {
      const res = await fetch('/brand-memory');
      return res.json();
    }
  );

  const { data: integrationData } = useSWR<{ integrations: IntegrationItem[] }>(
    '/integrations/list',
    async () => {
      const res = await fetch('/integrations/list');
      return res.json();
    }
  );

  const routines = useMemo(() => data?.routines || [], [data]);
  const templates = useMemo(() => data?.templates || [], [data]);
  const brands = useMemo(() => brandData?.brands || [], [brandData]);
  const integrations = useMemo(
    () => (integrationData?.integrations || []).filter((i) => !i.disabled),
    [integrationData]
  );

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [prompt, setPrompt] = useState('');
  const [brandId, setBrandId] = useState<string>('');
  const [scheduleType, setScheduleType] =
    useState<RoutineScheduleType>('weekly');
  const [everyHours, setEveryHours] = useState(24);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1]);
  const [hour, setHour] = useState(9);
  const [minute, setMinute] = useState(0);
  const [runAtLocal, setRunAtLocal] = useState(formatLocalDateTimeInput());
  const [cronExpression, setCronExpression] = useState('0 9 * * 1');
  const [timezone, setTimezone] = useState(browserTz || 'Asia/Ho_Chi_Minh');
  const [outputMode, setOutputMode] =
    useState<RoutineOutputMode>('draft_only');
  const [selectedChannels, setSelectedChannels] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [historyRoutine, setHistoryRoutine] = useState<AiRoutineItem | null>(
    null
  );
  const [runs, setRuns] = useState<AiRoutineRunItem[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);

  const resetForm = useCallback(() => {
    setEditingId(null);
    setName('');
    setDescription('');
    setPrompt('');
    setBrandId('');
    setScheduleType('weekly');
    setEveryHours(24);
    setDaysOfWeek([1]);
    setHour(9);
    setMinute(0);
    setRunAtLocal(formatLocalDateTimeInput());
    setCronExpression('0 9 * * 1');
    setTimezone(browserTz || 'Asia/Ho_Chi_Minh');
    setOutputMode('draft_only');
    setSelectedChannels([]);
  }, [browserTz]);

  const applyTemplate = useCallback(
    (tpl: AiRoutineTemplate) => {
      resetForm();
      setShowForm(true);
      setName(t(`ai_routine_tpl_${tpl.key}_name`, tpl.name));
      setDescription(t(`ai_routine_tpl_${tpl.key}_desc`, tpl.description));
      setPrompt(t(`ai_routine_tpl_${tpl.key}_prompt`, tpl.prompt));
      setScheduleType(tpl.scheduleType);
      setOutputMode(tpl.outputMode);
      if (tpl.scheduleConfig?.daysOfWeek) {
        setDaysOfWeek(tpl.scheduleConfig.daysOfWeek);
      }
      if (typeof tpl.scheduleConfig?.hour === 'number') {
        setHour(tpl.scheduleConfig.hour);
      }
      if (typeof tpl.scheduleConfig?.minute === 'number') {
        setMinute(tpl.scheduleConfig.minute);
      }
      if (typeof tpl.scheduleConfig?.everyHours === 'number') {
        setEveryHours(tpl.scheduleConfig.everyHours);
      }
    },
    [resetForm, t]
  );

  const startEdit = useCallback((r: AiRoutineItem) => {
    setEditingId(r.id);
    setName(r.name);
    setDescription(r.description || '');
    setPrompt(r.prompt);
    setBrandId(r.brandId || '');
    setScheduleType(r.scheduleType);
    setEveryHours(r.scheduleConfig?.everyHours || 24);
    setDaysOfWeek(
      r.scheduleConfig?.daysOfWeek?.length ? r.scheduleConfig.daysOfWeek : [1]
    );
    setHour(typeof r.scheduleConfig?.hour === 'number' ? r.scheduleConfig.hour : 9);
    setMinute(
      typeof r.scheduleConfig?.minute === 'number' ? r.scheduleConfig.minute : 0
    );
    setRunAtLocal(formatLocalDateTimeInput(r.scheduleConfig?.runAt));
    setCronExpression(r.cronExpression || '0 9 * * 1');
    setTimezone(r.timezone || 'Asia/Ho_Chi_Minh');
    setOutputMode(r.outputMode);
    setSelectedChannels(Array.isArray(r.integrationIds) ? r.integrationIds : []);
    setShowForm(true);
  }, []);

  const toggleDay = (d: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(d)
        ? prev.length > 1
          ? prev.filter((x) => x !== d)
          : prev
        : [...prev, d].sort((a, b) => a - b)
    );
  };

  const toggleChannel = (id: string) => {
    setSelectedChannels((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    if (!name.trim() || !prompt.trim()) {
      toaster.show(t('ai_routines_required_fields', 'Please enter both Routine Name and AI Prompt.'), 'warning');
      return;
    }

    const scheduleConfig: Record<string, any> = {};
    if (scheduleType === 'interval') {
      scheduleConfig.everyHours = Number(everyHours) || 24;
    } else if (scheduleType === 'weekly') {
      scheduleConfig.daysOfWeek = daysOfWeek;
      scheduleConfig.hour = Number(hour) || 0;
      scheduleConfig.minute = Number(minute) || 0;
    } else if (scheduleType === 'once') {
      const parsed = Date.parse(runAtLocal);
      if (Number.isNaN(parsed)) {
        toaster.show(t('ai_routines_invalid_once', 'One-off execution timestamp is invalid.'), 'warning');
        return;
      }
      scheduleConfig.runAt = new Date(parsed).toISOString();
    }

    try {
      setIsSaving(true);
      const body = {
        name: name.trim(),
        description: description.trim() || undefined,
        prompt: prompt.trim(),
        brandId: brandId || null,
        scheduleType,
        scheduleConfig,
        cronExpression: scheduleType === 'cron' ? cronExpression.trim() : undefined,
        timezone: timezone.trim() || 'Asia/Ho_Chi_Minh',
        outputMode,
        integrationIds: selectedChannels,
      };

      const res = await fetch(
        editingId ? `/ai-routines/${editingId}` : '/ai-routines',
        {
          method: editingId ? 'PUT' : 'POST',
          body: JSON.stringify(body),
        }
      );

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toaster.show(
          err?.message || t('ai_routines_save_failed', 'Could not save AI Routine.'),
          'warning'
        );
        return;
      }

      toaster.show(
        editingId
          ? t('ai_routines_updated_toast', 'Updated AI Routine!')
          : t(
              'ai_routines_created_toast',
              'Created AI Routine (Paused by default so you can test first).'
            ),
        'success'
      );
      setShowForm(false);
      resetForm();
      await mutate();
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggle = async (r: AiRoutineItem) => {
    try {
      setTogglingId(r.id);
      const res = await fetch(`/ai-routines/${r.id}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ isActive: !r.isActive }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toaster.show(
          err?.message || t('ai_routines_toggle_failed', 'Could not change Routine status.'),
          'warning'
        );
        return;
      }
      toaster.show(
        !r.isActive
          ? t('ai_routines_enabled_toast', 'Temporal schedule enabled!')
          : t('ai_routines_paused_toast', 'Routine paused.'),
        'success'
      );
      await mutate();
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (r: AiRoutineItem) => {
    const ok = await decision.open({
      title: t('delete_ai_routine', 'Delete AI Routine'),
      description: t('delete_ai_routine_confirm', {
        defaultValue:
          'Are you sure you want to delete "{{name}}" and remove its linked Temporal schedule?',
        name: r.name,
      }),
      approveLabel: t('delete', 'Delete'),
      cancelLabel: t('cancel', 'Cancel'),
      destructive: true,
    });
    if (!ok) return;

    const res = await fetch(`/ai-routines/${r.id}`, { method: 'DELETE' });
    if (res.ok) {
      toaster.show(t('ai_routines_deleted_toast', 'Deleted AI Routine.'), 'success');
      if (historyRoutine?.id === r.id) setHistoryRoutine(null);
      await mutate();
    } else {
      toaster.show(t('ai_routines_delete_failed', 'Could not delete AI Routine.'), 'warning');
    }
  };

  const loadRuns = useCallback(
    async (routineId: string) => {
      try {
        setLoadingRuns(true);
        const res = await fetch(`/ai-routines/${routineId}/runs`);
        const json = await res.json();
        setRuns(json?.runs || []);
      } finally {
        setLoadingRuns(false);
      }
    },
    [fetch]
  );

  const handleOpenHistory = async (r: AiRoutineItem) => {
    setHistoryRoutine(r);
    await loadRuns(r.id);
  };

  const handleRunNow = async (r: AiRoutineItem) => {
    try {
      setRunningId(r.id);
      const res = await fetch(`/ai-routines/${r.id}/run`, { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toaster.show(err?.message || t('ai_routines_run_failed', 'Could not trigger Routine dry-run.'), 'warning');
        return;
      }
      toaster.show(
        t('ai_routines_run_started_toast', {
          defaultValue:
            'Triggered dry-run for "{{name}}". Open History to inspect progress!',
          name: r.name,
        }),
        'success'
      );
      setHistoryRoutine(r);
      await loadRuns(r.id);
      setTimeout(() => {
        mutate();
        loadRuns(r.id);
      }, 4000);
    } finally {
      setRunningId(null);
    }
  };

  useEffect(() => {
    if (!historyRoutine) return;
    const hasRunning = runs.some((x) => x.status === 'running');
    if (!hasRunning) return;
    const timer = setInterval(() => {
      loadRuns(historyRoutine.id);
      mutate();
    }, 3500);
    return () => clearInterval(timer);
  }, [historyRoutine, runs, loadRuns, mutate]);

  return (
    <div className="flex flex-col gap-4 w-full text-textColor">
      {/* Header + Create */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <p className="text-xs text-textColor/70">
            {t('ai_routines_intro_text', 'Schedule background AI tasks via Temporal (research, content repurposing, or weekly summaries). New routines default to Paused so you can test safely first.')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (showForm) {
              setShowForm(false);
              resetForm();
            } else {
              resetForm();
              setShowForm(true);
            }
          }}
          className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#612BD3] hover:opacity-90 text-white transition-opacity cursor-pointer"
        >
          {showForm ? t('ai_routines_close_editor', 'Close Editor') : t('ai_routines_open_editor', '+ New AI Routine')}
        </button>
      </div>

      {/* Quick templates */}
      {templates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-newBgColor border border-newTableBorder">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-textColor/50 me-1">
            {t('ai_routines_quick_templates', 'Quick Templates:')}
          </span>
          {templates.map((tpl) => (
            <button
              key={tpl.key}
              type="button"
              onClick={() => applyTemplate(tpl)}
              title={t(`ai_routine_tpl_${tpl.key}_desc`, tpl.description)}
              className="px-2.5 py-1 rounded-lg text-xs font-medium bg-btnSimple hover:bg-boxHover border border-newTableBorder text-textColor cursor-pointer transition-colors"
            >
              + {t(`ai_routine_tpl_${tpl.key}_name`, tpl.name)}
            </button>
          ))}
        </div>
      )}

      {/* Editor form */}
      {showForm && (
        <div className="p-4 rounded-xl bg-newBgColor border border-[#612BD3]/40 flex flex-col gap-3.5">
          <div className="text-sm font-semibold text-textColor">
            {editingId ? t('ai_routines_edit_heading', 'Edit AI Routine') : t('ai_routines_create_heading', 'Create New AI Routine')}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-textColor/80">
                {t('ai_routines_name_label', 'Routine Name *')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('ai_routines_name_placeholder', 'e.g. Monday Morning Digest')}
                className="px-3 py-2 rounded-lg text-xs bg-newBgColorInner border border-newTableBorder text-textColor focus:outline-none focus:border-[#612BD3]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-textColor/80">
                {t('ai_routines_brand_label', 'Target Brand Profile')}
              </label>
              <select
                value={brandId}
                onChange={(e) => setBrandId(e.target.value)}
                className="px-3 py-2 rounded-lg text-xs bg-newBgColorInner border border-newTableBorder text-textColor focus:outline-none focus:border-[#612BD3]"
              >
                <option value="">{t('ai_routines_brand_auto', 'Auto (by channel / default)')}</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.slug})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-textColor/80">
              {t('ai_routines_prompt_label', 'AI Instructions Prompt *')}
            </label>
            <textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t('ai_routines_prompt_placeholder', 'Describe what the AI should research, write, and save...')}
              className="px-3 py-2 rounded-lg text-xs bg-newBgColorInner border border-newTableBorder text-textColor focus:outline-none focus:border-[#612BD3]"
            />
          </div>

          {/* Schedule configuration */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-textColor/80">
                {t('ai_routines_schedule_type_label', 'Schedule Frequency')}
              </label>
              <select
                value={scheduleType}
                onChange={(e) =>
                  setScheduleType(e.target.value as RoutineScheduleType)
                }
                className="px-3 py-2 rounded-lg text-xs bg-newBgColorInner border border-newTableBorder text-textColor"
              >
                <option value="weekly">{t('ai_routines_sched_weekly', 'Weekly (days & time)')}</option>
                <option value="interval">{t('ai_routines_sched_interval', 'Interval (every N hours)')}</option>
                <option value="once">{t('ai_routines_sched_once', 'Run Once (One-off)')}</option>
                <option value="cron">{t('ai_routines_sched_cron', 'Advanced Cron Expression')}</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-textColor/80">
                {t('ai_routines_output_mode_label', 'Output Mode')}
              </label>
              <select
                value={outputMode}
                onChange={(e) =>
                  setOutputMode(e.target.value as RoutineOutputMode)
                }
                className="px-3 py-2 rounded-lg text-xs bg-newBgColorInner border border-newTableBorder text-textColor"
              >
                <option value="draft_only">{t('ai_routines_mode_draft_only_opt', 'Create Drafts Only (Recommended)')}</option>
                <option value="notify_only">{t('ai_routines_mode_notify_only_opt', 'Notify Only (No Posts)')}</option>
                <option value="auto_schedule">{t('ai_routines_mode_auto_schedule_opt', 'Auto Schedule / Publish')}</option>
              </select>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-textColor/80">
                {t('ai_routines_timezone_label', 'Timezone')}
              </label>
              <input
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="Asia/Ho_Chi_Minh"
                className="px-3 py-2 rounded-lg text-xs bg-newBgColorInner border border-newTableBorder text-textColor"
              />
            </div>
          </div>

          {/* Detailed schedule inputs */}
          {scheduleType === 'weekly' && (
            <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg bg-newBgColorInner border border-newTableBorder">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs text-textColor/70 me-1">{t('ai_routines_days_label', 'Days:')}</span>
                {WEEKDAY_OPTIONS.map((w) => (
                  <button
                    key={w.value}
                    type="button"
                    onClick={() => toggleDay(w.value)}
                    className={clsx(
                      'px-2.5 py-1 rounded text-xs font-medium border cursor-pointer',
                      daysOfWeek.includes(w.value)
                        ? 'bg-[#612BD3] text-white border-[#612BD3]'
                        : 'bg-newBgColor text-textColor/70 border-newTableBorder'
                    )}
                  >
                    {t(w.labelKey, w.label)}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-textColor/70">{t('ai_routines_time_label', 'Time:')}</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={hour}
                  onChange={(e) => setHour(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded text-xs bg-newBgColor border border-newTableBorder text-textColor"
                />
                <span>:</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={minute}
                  onChange={(e) => setMinute(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded text-xs bg-newBgColor border border-newTableBorder text-textColor"
                />
              </div>
            </div>
          )}

          {scheduleType === 'interval' && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-newBgColorInner border border-newTableBorder">
              <span className="text-xs text-textColor/70">{t('ai_routines_repeat_prefix', 'Repeat every')}</span>
              <input
                type="number"
                min={1}
                max={168}
                value={everyHours}
                onChange={(e) => setEveryHours(Number(e.target.value))}
                className="w-20 px-2.5 py-1 rounded text-xs bg-newBgColor border border-newTableBorder text-textColor"
              />
              <span className="text-xs text-textColor/70">{t('ai_routines_repeat_suffix', 'hours (1 - 168h)')}</span>
            </div>
          )}

          {scheduleType === 'once' && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-newBgColorInner border border-newTableBorder">
              <span className="text-xs text-textColor/70">{t('ai_routines_once_at', 'Run timestamp:')}</span>
              <input
                type="datetime-local"
                value={runAtLocal}
                onChange={(e) => setRunAtLocal(e.target.value)}
                className="px-2.5 py-1 rounded text-xs bg-newBgColor border border-newTableBorder text-textColor"
              />
            </div>
          )}

          {scheduleType === 'cron' && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-newBgColorInner border border-newTableBorder">
              <span className="text-xs text-textColor/70">{t('ai_routines_cron_label', 'Cron (5 fields):')}</span>
              <input
                type="text"
                value={cronExpression}
                onChange={(e) => setCronExpression(e.target.value)}
                placeholder="0 9 * * 1"
                className="flex-1 px-2.5 py-1 rounded text-xs font-mono bg-newBgColor border border-newTableBorder text-textColor"
              />
            </div>
          )}

          {/* Output mode helper */}
          <div className="text-[11px] text-textColor/65">
            {t(OUTPUT_MODE_META[outputMode].descKey, OUTPUT_MODE_META[outputMode].desc)}
          </div>

          {/* Target integrations */}
          {integrations.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-textColor/80">
                {t('ai_routines_channels_label', 'Target channels (leave empty to let AI inspect all connected channels):')}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {integrations.map((ch) => {
                  const selected = selectedChannels.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => toggleChannel(ch.id)}
                      className={clsx(
                        'px-2.5 py-1 rounded-lg text-xs border cursor-pointer transition-colors',
                        selected
                          ? 'bg-[#612BD3]/15 text-textColor border-[#612BD3]'
                          : 'bg-newBgColorInner text-textColor/70 border-newTableBorder'
                      )}
                    >
                      {ch.name} ({ch.providerIdentifier})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-newTableBorder">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-btnSimple hover:bg-boxHover border border-newTableBorder text-textColor cursor-pointer"
            >
              {t('cancel', 'Cancel')}
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#612BD3] hover:opacity-90 text-white cursor-pointer disabled:opacity-50"
            >
              {isSaving
                ? t('saving', 'Saving...')
                : editingId
                ? t('ai_routines_save_edit', 'Save Changes')
                : t('ai_routines_create_btn', 'Create Routine')}
            </button>
          </div>
        </div>
      )}

      {/* List of Routines */}
      {isLoading ? (
        <div className="text-xs text-textColor/60 py-6 text-center">
          {t('ai_routines_loading', 'Loading AI Routines...')}
        </div>
      ) : routines.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-newTableBorder text-center text-xs text-textColor/60">
          {t('ai_routines_empty', 'No AI Routines yet. Pick a quick template above or click + New AI Routine to start.')}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {routines.map((r) => {
            const modeInfo = OUTPUT_MODE_META[r.outputMode] || OUTPUT_MODE_META.draft_only;
            return (
              <div
                key={r.id}
                className="p-4 rounded-xl bg-newBgColor border border-newTableBorder flex flex-col gap-2.5"
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-textColor">
                        {r.name}
                      </span>
                      <span
                        className={clsx(
                          'text-[11px] font-medium px-2 py-0.5 rounded-full border',
                          r.isActive
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : 'bg-zinc-500/10 text-zinc-400 border-zinc-500/20'
                        )}
                      >
                        {r.isActive ? t('ai_routines_status_active', 'Active (Temporal)') : t('ai_routines_status_paused', 'Paused')}
                      </span>
                      <span
                        className={clsx(
                          'text-[11px] font-medium px-2 py-0.5 rounded-full border',
                          modeInfo.badgeClass
                        )}
                      >
                        {t(modeInfo.labelKey, modeInfo.label)}
                      </span>
                      {r.brand && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-300 border border-purple-500/20">
                          Brand: {r.brand.name}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-textColor/65">
                      {describeSchedule(r, t)}
                      {r.lastRunAt && (
                        <span className="ms-2">
                          {t('ai_routines_last_run', '· Last run:')} {new Date(r.lastRunAt).toLocaleString()} (
                          {r.lastStatus || 'unknown'})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      disabled={togglingId === r.id}
                      onClick={() => handleToggle(r)}
                      className={clsx(
                        'px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors disabled:opacity-50',
                        r.isActive
                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/30 hover:bg-amber-500/20'
                          : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                      )}
                    >
                      {r.isActive ? t('ai_routines_pause_btn', 'Pause') : t('ai_routines_enable_btn', 'Enable')}
                    </button>
                    <button
                      type="button"
                      disabled={runningId === r.id}
                      onClick={() => handleRunNow(r)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-[#612BD3]/15 hover:bg-[#612BD3]/25 text-purple-300 border border-[#612BD3]/30 cursor-pointer disabled:opacity-50"
                    >
                      {runningId === r.id ? t('ai_routines_sending_btn', 'Starting...') : t('ai_routines_run_now_btn', 'Run Now')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenHistory(r)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-btnSimple hover:bg-boxHover border border-newTableBorder text-textColor cursor-pointer"
                    >
                      {t('ai_routines_history_btn', 'History')}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(r)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-btnSimple hover:bg-boxHover border border-newTableBorder text-textColor cursor-pointer"
                    >
                      {t('edit', 'Edit')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(r)}
                      className="px-2.5 py-1 rounded-lg text-xs font-medium bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 cursor-pointer"
                    >
                      {t('delete', 'Delete')}
                    </button>
                  </div>
                </div>

                {!compact && (
                  <p className="text-xs text-textColor/80 line-clamp-2 whitespace-pre-wrap">
                    {r.prompt}
                  </p>
                )}

                {r.lastError && r.lastStatus === 'failed' && (
                  <div className="text-[11px] text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
                    {t('ai_routines_last_error', 'Latest error:')} {r.lastError}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Run History Panel */}
      {historyRoutine && (
        <div className="p-4 rounded-xl bg-newBgColor border border-newTableBorder flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-textColor">
                {t('ai_routines_history_title', { defaultValue: 'Run History: {{name}}', name: historyRoutine.name })}
              </h4>
              <p className="text-[11px] text-textColor/60">
                {t('ai_routines_history_subtitle', 'Showing up to 30 most recent runs and created posts.')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => loadRuns(historyRoutine.id)}
                className="px-2.5 py-1 rounded text-xs bg-btnSimple hover:bg-boxHover border border-newTableBorder cursor-pointer"
              >
                {t('ai_routines_refresh', 'Refresh')}
              </button>
              <button
                type="button"
                onClick={() => setHistoryRoutine(null)}
                className="px-2.5 py-1 rounded text-xs bg-btnSimple hover:bg-boxHover border border-newTableBorder cursor-pointer"
              >
                {t('ai_routines_close', 'Close')}
              </button>
            </div>
          </div>

          {loadingRuns ? (
            <div className="text-xs text-textColor/60 py-3">{t('ai_routines_history_loading', 'Loading history...')}</div>
          ) : runs.length === 0 ? (
            <div className="text-xs text-textColor/60 py-3">
              {t('ai_routines_history_empty', 'No runs recorded yet. Click Run Now to test this routine.')}
            </div>
          ) : (
            <div className="flex flex-col gap-2 max-h-[320px] overflow-y-auto pr-1">
              {runs.map((run) => (
                <div
                  key={run.id}
                  className="p-3 rounded-lg bg-newBgColorInner border border-newTableBorder flex flex-col gap-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span
                        className={clsx(
                          'px-2 py-0.5 rounded-full text-[11px] font-semibold',
                          run.status === 'success'
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : run.status === 'failed'
                            ? 'bg-red-500/15 text-red-400'
                            : run.status === 'running'
                            ? 'bg-amber-500/15 text-amber-400 animate-pulse'
                            : 'bg-zinc-500/15 text-zinc-400'
                        )}
                      >
                        {run.status}
                      </span>
                      <span className="text-textColor/60">
                        ({run.triggeredBy === 'manual' ? t('ai_routines_trigger_manual', 'Manual Run') : t('ai_routines_trigger_schedule', 'Scheduled')})
                      </span>
                    </div>
                    <span className="text-textColor/60">
                      {new Date(run.startedAt).toLocaleString()}
                    </span>
                  </div>

                  {run.summary && (
                    <div className="text-textColor/85 whitespace-pre-wrap leading-relaxed">
                      {run.summary}
                    </div>
                  )}

                  {run.errorMessage && (
                    <div className="text-red-400 whitespace-pre-wrap">
                      {t('ai_routines_error_prefix', 'Error:')} {run.errorMessage}
                    </div>
                  )}

                  {Array.isArray(run.createdPostIds) &&
                    run.createdPostIds.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {run.createdPostIds.map((item) => (
                          <a
                            key={item.postId}
                            href={item.previewUrl || `/p/${item.postId}?share=true`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-0.5 rounded bg-[#612BD3]/15 text-purple-300 border border-[#612BD3]/30 hover:underline text-[11px]"
                          >
                            {t('ai_routines_view_post', { defaultValue: 'View post ({{state}})', state: item.state || 'DRAFT' })}
                          </a>
                        ))}
                      </div>
                    )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const AiRoutinesSettingsCard: FC = () => {
  const t = useT();
  const fetch = useFetch();
  const { data } = useSWR<{ routines: AiRoutineItem[] }>(
    '/ai-routines',
    async () => {
      const res = await fetch('/ai-routines');
      return res.json();
    }
  );
  const routines = data?.routines || [];
  const activeCount = routines.filter((r) => r.isActive).length;

  return (
    <div className="bg-newBgColorInnerInner rounded-[12px] border border-newBorder overflow-hidden">
      {/* Uniform Header Bar */}
      <div className="bg-newBgColorInner px-[20px] mobile:px-[14px] py-[14px] border-b border-newBorder flex items-start justify-between gap-[12px] mobile:flex-col">
        <div className="flex items-start gap-[12px]">
          <div className="w-[38px] h-[38px] rounded-[10px] bg-gradient-to-tr from-[#612BD3] to-[#0EA5E9] text-white flex items-center justify-center shrink-0 shadow-sm mt-[2px]">
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <div>
            <div className="text-[15px] font-[600] flex items-center gap-[8px] flex-wrap">
              <span>
                {t('ai_routines_title', 'AI Routines (Scheduled AI Tasks)')}
              </span>
              <span
                className={clsx(
                  'inline-flex items-center gap-[5px] px-[8px] py-[2px] rounded-full text-[11px] font-medium border',
                  activeCount > 0
                    ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                    : 'bg-btnSimple text-customColor18 border-newBorder'
                )}
              >
                {activeCount > 0
                  ? t('ai_routines_active_badge', {
                      defaultValue: '{{count}} schedule(s) active',
                      count: activeCount,
                    })
                  : t('ai_routines_count_badge', {
                      defaultValue: '{{total}} task(s) ({{active}} active)',
                      total: routines.length,
                      active: activeCount,
                    })}
              </span>
            </div>
            <div className="text-[13px] text-customColor18 mt-[2px]">
              {t(
                'ai_routines_subtitle',
                'Schedule background AI tasks via Temporal (weekly, hourly interval, or one-off) to draft posts or summarize reports.'
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Body + Admin Notes */}
      <div className="p-[20px] mobile:p-[14px] flex flex-col gap-[16px]">
        <div className="rounded-[8px] border border-newBorder bg-newBgColorInner px-[14px] py-[10px] text-[12px] text-customColor18 leading-relaxed grid grid-cols-1 md:grid-cols-3 gap-2">
          <div>
            <span className="font-[600] text-textColor">
              {t('ai_routines_note_output_title', 'Output Modes: ')}
            </span>
            <code className="font-mono text-indigo-400">draft_only</code>
            {t('ai_routines_note_output_suffix', ' forces Draft posts;')}{' '}
            <code className="font-mono text-sky-400">notify_only</code>
            {t(
              'ai_routines_note_output_notify',
              ' sends reports only without creating or deleting posts.'
            )}
          </div>
          <div>
            <span className="font-[600] text-textColor">
              {t('ai_routines_note_overlap_title', 'Overlap Protection: ')}
            </span>
            {t('ai_routines_note_overlap_prefix', 'Temporal enforces ')}
            <code className="font-mono">OverlapPolicy.SKIP</code>
            {t(
              'ai_routines_note_overlap_suffix',
              ' so overlapping triggers skip cleanly if a run is in progress.'
            )}
          </div>
          <div>
            <span className="font-[600] text-textColor">
              {t('ai_routines_note_safe_title', 'Recommended Flow: ')}
            </span>
            {t('ai_routines_note_safe_prefix', 'New or imported routines start ')}
            <strong>{t('ai_routines_note_safe_paused', 'Paused')}</strong>
            {t('ai_routines_note_safe_mid', '; click ')}
            <strong>{t('ai_routines_note_safe_run', 'Run Now')}</strong>
            {t(
              'ai_routines_note_safe_end',
              ' to verify output before enabling the schedule.'
            )}
          </div>
        </div>

        <AiRoutinesManager />
      </div>
    </div>
  );
};

export const AiRoutinesModal: FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const t = useT();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-newBgColor border border-newTableBorder rounded-2xl p-6 max-w-4xl w-full shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-newTableBorder mb-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#612BD3]/10 text-[#612BD3] flex items-center justify-center">
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
            <div>
              <h3 className="font-semibold text-base text-textColor">
                {t('ai_routines_title', 'AI Routines (Scheduled AI Tasks)')}
              </h3>
              <p className="text-xs text-textColor/60">
                {t('ai_routines_modal_desc', 'Manage scheduled AI tasks, run manual dry-runs, and inspect execution logs.')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-textColor/60 hover:text-textColor p-1 cursor-pointer"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <AiRoutinesManager />
      </div>
    </div>
  );
};

