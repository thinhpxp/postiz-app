'use client';

import React, { FC, useEffect, useRef, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import copy from 'copy-to-clipboard';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export interface IntakeConfigResponse {
  isAdmin: boolean;
  organizationId: string;
  telegram: {
    isConfigured: boolean;
    hasBotToken: boolean;
    maskedBotToken: string;
    hasWebhookSecret: boolean;
    maskedWebhookSecret: string;
    allowedChatIds: string;
    defaultOrgId: string;
    debounceSeconds: number;
    webhookUrl: string;
  };
}

export const IntakeSettingsCard: FC = () => {
  const fetch = useFetch();
  const toaster = useToaster();
  const t = useT();

  const { data, mutate, isLoading } = useSWR<IntakeConfigResponse>(
    '/intake/config',
    async () => {
      const res = await fetch('/intake/config');
      return res.json();
    }
  );

  const [tgToken, setTgToken] = useState('');
  const [tgSecret, setTgSecret] = useState('');
  const [tgAllowedIds, setTgAllowedIds] = useState('');
  const [tgDebounce, setTgDebounce] = useState(6);
  const [isSaving, setIsSaving] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);

  useEffect(() => {
    if (!data) return;
    setTgToken('');
    setTgSecret('');
    setTgAllowedIds(data.telegram?.allowedChatIds || '');
    setTgDebounce(data.telegram?.debounceSeconds || 6);
  }, [data]);

  const handleSaveTelegram = async () => {
    try {
      setIsSaving(true);
      const res = await fetch('/intake/config', {
        method: 'POST',
        body: JSON.stringify({
          telegram: {
            ...(tgToken.trim() ? { botToken: tgToken.trim() } : {}),
            ...(tgSecret.trim() ? { webhookSecret: tgSecret.trim() } : {}),
            allowedChatIds: tgAllowedIds.trim(),
            debounceSeconds: Number(tgDebounce) || 6,
          },
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toaster.show(
          err?.message || t('tg_save_failed', 'Could not save Telegram configuration.'),
          'warning'
        );
        return;
      }
      const next = await res.json();
      await mutate(next, false);
      setTgToken('');
      setTgSecret('');
      toaster.show(
        t('tg_saved_toast', 'Saved Telegram Bot Intake configuration!'),
        'success'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleRegisterTelegramWebhook = async () => {
    try {
      setIsRegistering(true);
      const res = await fetch('/intake/telegram/register-webhook', {
        method: 'POST',
      });
      const json = await res.json().catch(() => ({}));
      if (json?.ok) {
        toaster.show(
          t('tg_register_success', {
            defaultValue: 'Registered Webhook with Telegram ({{url}})!',
            url: json.webhookUrl,
          }),
          'success'
        );
      } else {
        toaster.show(
          json?.description ||
            t('tg_register_failed', 'Could not register Telegram Webhook.'),
          'warning'
        );
      }
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <div className="bg-newBgColorInnerInner rounded-[12px] border border-newBorder overflow-hidden">
      {/* Uniform Header Bar */}
      <div className="bg-newBgColorInner px-[20px] mobile:px-[14px] py-[14px] border-b border-newBorder flex items-start justify-between gap-[12px] mobile:flex-col">
        <div className="flex items-start gap-[12px]">
          <div className="w-[38px] h-[38px] rounded-[10px] bg-gradient-to-tr from-[#0284C7] to-[#38BDF8] text-white flex items-center justify-center shrink-0 shadow-sm mt-[2px]">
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
                d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
              />
            </svg>
          </div>
          <div>
            <div className="text-[15px] font-[600] flex items-center gap-[8px] flex-wrap">
              <span>{t('tg_intake_title', 'Telegram Quick Intake (Webhook)')}</span>
              {data?.telegram?.isConfigured ? (
                <span className="inline-flex items-center gap-[5px] px-[8px] py-[2px] rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                  <span className="w-[6px] h-[6px] rounded-full bg-emerald-500 inline-block" />
                  {t('tg_intake_connected', 'Connected')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-[5px] px-[8px] py-[2px] rounded-full text-[11px] font-medium bg-btnSimple text-customColor18 border border-newBorder">
                  <span className="w-[6px] h-[6px] rounded-full bg-customColor18 inline-block" />
                  {t('not_configured', 'Not configured')}
                </span>
              )}
            </div>
            <div className="text-[13px] text-customColor18 mt-[2px]">
              {t(
                'tg_intake_desc',
                'Send links, notes, or images from mobile via Telegram; AI coalesces consecutive messages (Redis debounce), uploads media, and creates a Draft with preview link.'
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="p-[20px] mobile:p-[14px] flex flex-col gap-[16px]">
        {/* Quick Guide + Security Warning */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-[8px] border border-newBorder bg-newBgColorInner px-[14px] py-[10px] text-[12px] text-customColor18 leading-relaxed">
            <div className="font-[600] text-textColor mb-1">
              {t('tg_setup_steps_title', '4-Step Quick Setup:')}
            </div>
            <ol className="list-decimal list-inside space-y-0.5">
              <li>
                {t('tg_setup_step_1_pre', 'Create a bot via ')}{' '}
                <code className="font-mono">@BotFather</code>
                {t('tg_setup_step_1_post', ' and paste Bot Token.')}
              </li>
              <li>
                {t('tg_setup_step_2_pre', 'Get personal/group Chat ID via ')}{' '}
                <code className="font-mono">@userinfobot</code>.
              </li>
              <li>
                {t(
                  'tg_setup_step_3',
                  'Enter Webhook Secret Token and click Save Telegram Intake.'
                )}
              </li>
              <li>
                {t(
                  'tg_setup_step_4',
                  'Click Register Telegram Webhook to complete.'
                )}
              </li>
            </ol>
          </div>
          <div className="rounded-[8px] border border-amber-500/30 bg-amber-500/5 px-[14px] py-[10px] text-[12px] text-customColor18 leading-relaxed">
            <div className="font-[600] text-amber-500 mb-1">
              {t('tg_security_title', 'Mandatory Security (Fail-closed):')}
            </div>
            <p>
              {t('tg_security_body_pre', 'System rejects ')}
              <strong>
                {t('tg_security_body_strong1', '100% of requests (HTTP 403)')}
              </strong>
              {t('tg_security_body_mid', ' if ')}
              <strong>Allowed Chat IDs</strong>
              {t(
                'tg_security_body_post',
                ' is empty or messages come from unlisted IDs. Bot Token and Secret are AES-256 encrypted before saving.'
              )}
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="text-xs text-textColor/60 py-2">
            {t('tg_loading', 'Loading Telegram settings...')}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="p-3 rounded-[8px] bg-newBgColorInner border border-newBorder flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs flex items-center gap-2 flex-wrap">
                <span className="text-customColor18 font-medium">
                  {t('tg_webhook_url_label', 'Webhook URL:')}
                </span>
                <code className="font-mono text-textColor break-all">
                  {data?.telegram?.webhookUrl}
                </code>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (data?.telegram?.webhookUrl) {
                    copy(data.telegram.webhookUrl);
                    toaster.show(
                      t('tg_webhook_copied', 'Copied Telegram Webhook URL!'),
                      'success'
                    );
                  }
                }}
                className="px-2.5 py-1 rounded bg-btnSimple hover:bg-boxHover border border-newBorder text-xs cursor-pointer"
              >
                {t('copy_url', 'Copy URL')}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-textColor/80">
                  {t('tg_bot_token_label', 'Bot Token (@BotFather)')}
                </label>
                <input
                  type="password"
                  value={tgToken}
                  onChange={(e) => setTgToken(e.target.value)}
                  placeholder={
                    data?.telegram?.maskedBotToken || '123456789:ABCdef...'
                  }
                  disabled={!data?.isAdmin}
                  className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColorInner border border-newBorder text-textColor"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-textColor/80">
                  {t(
                    'tg_webhook_secret_label',
                    'Webhook Secret Token (Recommended)'
                  )}
                </label>
                <input
                  type="password"
                  value={tgSecret}
                  onChange={(e) => setTgSecret(e.target.value)}
                  placeholder={
                    data?.telegram?.maskedWebhookSecret ||
                    t(
                      'tg_webhook_secret_placeholder',
                      'Random secret (Header X-Telegram-Bot-Api-Secret-Token)'
                    )
                  }
                  disabled={!data?.isAdmin}
                  className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColorInner border border-newBorder text-textColor"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-textColor/80">
                  {t(
                    'tg_allowed_ids_label',
                    'Allowed Chat IDs (Comma-separated)'
                  )}
                </label>
                <input
                  type="text"
                  value={tgAllowedIds}
                  onChange={(e) => setTgAllowedIds(e.target.value)}
                  placeholder={t(
                    'tg_allowed_ids_placeholder',
                    'e.g. 123456789, -100987654321'
                  )}
                  disabled={!data?.isAdmin}
                  className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColorInner border border-newBorder text-textColor"
                />
                <span className="text-[11px] text-customColor18">
                  {t(
                    'tg_allowed_ids_hint',
                    'Only accounts or groups listed here can trigger intake drafts.'
                  )}
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-textColor/80">
                  {t(
                    'tg_debounce_label',
                    'Coalesce Window (Debounce, 1–30 seconds)'
                  )}
                </label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={tgDebounce}
                  onChange={(e) => setTgDebounce(Number(e.target.value))}
                  disabled={!data?.isAdmin}
                  className="px-3 py-2 rounded-lg text-xs bg-newBgColorInner border border-newBorder text-textColor"
                />
                <span className="text-[11px] text-customColor18">
                  {t('tg_debounce_hint', {
                    defaultValue:
                      'Waits {{seconds}}s after the last message to combine text + multiple images into 1 cohesive draft.',
                    seconds: tgDebounce,
                  })}
                </span>
              </div>
            </div>

            {data?.isAdmin ? (
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-newBorder flex-wrap">
                <button
                  type="button"
                  disabled={isRegistering || !data?.telegram?.hasBotToken}
                  onClick={handleRegisterTelegramWebhook}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-btnSimple hover:bg-boxHover border border-newBorder text-textColor cursor-pointer disabled:opacity-50"
                >
                  {isRegistering
                    ? t('tg_registering', 'Registering...')
                    : t('tg_register_webhook', 'Register Telegram Webhook')}
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSaveTelegram}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#612BD3] hover:bg-[#5520CB] text-white cursor-pointer disabled:opacity-50"
                >
                  {isSaving
                    ? t('saving', 'Saving...')
                    : t('tg_save_btn', 'Save Telegram Intake')}
                </button>
              </div>
            ) : (
              <div className="text-xs text-amber-500">
                {t(
                  'tg_admin_only',
                  'Only Admin / SuperAdmin can modify Telegram Intake settings.'
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export const AiProfilePortabilityCard: FC = () => {
  const fetch = useFetch();
  const toaster = useToaster();
  const t = useT();
  const { mutate } = useSWRConfig();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [markdownInput, setMarkdownInput] = useState('');
  const [lastResult, setLastResult] = useState<{
    brandsCreated: number;
    brandsUpdated: number;
    topicsSaved: number;
    routinesImported: number;
    skippedRoutines: number;
  } | null>(null);

  const handleExport = async () => {
    try {
      setIsExporting(true);
      const res = await fetch('/brand-memory/export-profile');
      if (!res.ok) {
        toaster.show(
          t('profile_export_failed', 'Could not export AI profile.'),
          'warning'
        );
        return;
      }
      const data = await res.json();
      const blob = new Blob([data.markdown || ''], {
        type: 'text/markdown;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = data.filename || 'postiz-ai-profile.md';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toaster.show(
        t('profile_export_success', {
          defaultValue:
            'Exported profile ({{brands}} Brand(s), {{topics}} topic(s), {{routines}} Routine(s) — ZERO keys/secrets)!',
          brands: data.stats?.brands || 0,
          topics: data.stats?.topics || 0,
          routines: data.stats?.routines || 0,
        }),
        'success'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setMarkdownInput(String(reader.result || ''));
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleImport = async () => {
    if (!markdownInput.trim()) {
      toaster.show(
        t('profile_import_empty', 'Please choose a .md file or paste profile contents.'),
        'warning'
      );
      return;
    }
    try {
      setIsImporting(true);
      const res = await fetch('/brand-memory/import-profile', {
        method: 'POST',
        body: JSON.stringify({ markdown: markdownInput }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toaster.show(
          err?.message || t('profile_import_failed', 'Error importing AI profile.'),
          'warning'
        );
        return;
      }
      const result = await res.json();
      setLastResult(result);
      await Promise.all([mutate('/brand-memory'), mutate('/ai-routines')]);
      toaster.show(
        t('profile_import_success', {
          defaultValue:
            'Imported: +{{brandsCreated}} new Brand(s), {{brandsUpdated}} updated, {{topicsSaved}} topic(s), {{routinesImported}} Routine(s) (Paused).',
          brandsCreated: result.brandsCreated,
          brandsUpdated: result.brandsUpdated,
          topicsSaved: result.topicsSaved,
          routinesImported: result.routinesImported,
        }),
        'success'
      );
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="bg-newBgColorInnerInner rounded-[12px] border border-newBorder overflow-hidden">
      {/* Uniform Header Bar */}
      <div className="bg-newBgColorInner px-[20px] mobile:px-[14px] py-[14px] border-b border-newBorder flex items-start justify-between gap-[12px] mobile:flex-col">
        <div className="flex items-start gap-[12px]">
          <div className="w-[38px] h-[38px] rounded-[10px] bg-gradient-to-tr from-[#059669] to-[#34D399] text-white flex items-center justify-center shrink-0 shadow-sm mt-[2px]">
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
                d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"
              />
            </svg>
          </div>
          <div>
            <div className="text-[15px] font-[600] flex items-center gap-[8px] flex-wrap">
              <span>
                {t('profile_portability_title', 'Backup & Share AI Profile (.md)')}
              </span>
              <span className="inline-flex items-center gap-[4px] px-[8px] py-[2px] rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                {t('profile_no_secrets_badge', 'Zero Secrets Exported')}
              </span>
            </div>
            <div className="text-[13px] text-customColor18 mt-[2px]">
              {t(
                'profile_portability_desc',
                'Export or import Brand Memory and AI Routines across workspaces as a portable Markdown file (YAML frontmatter).'
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={isExporting}
          onClick={handleExport}
          className="px-4 py-2 rounded-[8px] text-xs font-semibold bg-[#612BD3] hover:bg-[#5520CB] text-white cursor-pointer disabled:opacity-50 shrink-0"
        >
          {isExporting
            ? t('profile_exporting', 'Exporting...')
            : t('profile_export_btn', 'Export AI Profile (.md)')}
        </button>
      </div>

      {/* Body */}
      <div className="p-[20px] mobile:p-[14px] flex flex-col gap-[16px]">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
          <div className="rounded-[8px] border border-newBorder bg-newBgColorInner px-[14px] py-[10px] text-customColor18 leading-relaxed">
            <span className="font-[600] text-textColor">
              {t('profile_export_data_title', 'Included in Export: ')}
            </span>
            {t(
              'profile_export_data_body',
              'Model name, approvalMode preference, all Brand Profiles & Topics, and AI Routine definitions.'
            )}
          </div>
          <div className="rounded-[8px] border border-newBorder bg-newBgColorInner px-[14px] py-[10px] text-customColor18 leading-relaxed">
            <span className="font-[600] text-textColor">
              {t('profile_import_safety_title', 'Import Safeguards: ')}
            </span>
            {t(
              'profile_import_safety_body_pre',
              '512 KB cap, auto-redacts keys/tokens into '
            )}
            <code className="font-mono">«redacted»</code>
            {t(
              'profile_import_safety_body_post',
              ', and forces every imported Routine to Paused.'
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 p-3.5 rounded-[10px] bg-newBgColorInner border border-newBorder">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-textColor">
              {t('profile_import_label', 'Import profile from .md:')}
            </span>
            <div>
              <input
                ref={fileRef}
                type="file"
                accept=".md,.markdown,text/markdown,text/plain"
                onChange={handleFileSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-3 py-1 rounded-lg text-xs bg-btnSimple hover:bg-boxHover border border-newBorder cursor-pointer"
              >
                {t('profile_choose_file', 'Choose .md file')}
              </button>
            </div>
          </div>

          <textarea
            rows={4}
            value={markdownInput}
            onChange={(e) => setMarkdownInput(e.target.value)}
            placeholder={t(
              'profile_textarea_placeholder',
              'Or paste contents of postiz-ai-profile.md (starting with --- ... ---) here...'
            )}
            className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColor border border-newBorder text-textColor"
          />

          <div className="flex items-center justify-between gap-2 flex-wrap">
            {lastResult ? (
              <span className="text-xs text-emerald-400">
                {t('profile_import_result_summary', {
                  defaultValue:
                    'Result: +{{brandsCreated}} new Brand(s) · {{brandsUpdated}} updated Brand(s) · {{topicsSaved}} topic(s) · +{{routinesImported}} Routine(s) (Paused)',
                  brandsCreated: lastResult.brandsCreated,
                  brandsUpdated: lastResult.brandsUpdated,
                  topicsSaved: lastResult.topicsSaved,
                  routinesImported: lastResult.routinesImported,
                })}
              </span>
            ) : (
              <span className="text-[11px] text-customColor18">
                {t(
                  'profile_import_note',
                  'Duplicate routine names are skipped; bind channels and enable schedules after importing.'
                )}
              </span>
            )}
            <button
              type="button"
              disabled={isImporting || !markdownInput.trim()}
              onClick={handleImport}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50"
            >
              {isImporting
                ? t('profile_importing', 'Importing...')
                : t('profile_import_btn', 'Import Profile into Workspace')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
