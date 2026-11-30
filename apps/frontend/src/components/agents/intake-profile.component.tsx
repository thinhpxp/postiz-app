'use client';

import React, { FC, useEffect, useRef, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import copy from 'copy-to-clipboard';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';

interface IntakeConfigResponse {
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
        toaster.show(err?.message || 'Không thể lưu cấu hình Telegram.', 'warning');
        return;
      }
      const next = await res.json();
      await mutate(next, false);
      setTgToken('');
      setTgSecret('');
      toaster.show('Đã lưu cấu hình Telegram Bot Intake!', 'success');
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
          `Đã đăng ký Webhook với Telegram (${json.webhookUrl})!`,
          'success'
        );
      } else {
        toaster.show(
          json?.description || 'Không thể đăng ký Webhook Telegram.',
          'warning'
        );
      }
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <div className="border border-newTableBorder rounded-[12px] p-[24px] bg-newBgColorInner flex flex-col gap-[16px]">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="text-[18px] font-semibold text-textColor">
            Gửi tin nhanh từ Telegram (Intake Webhook)
          </h3>
          <p className="text-[13px] text-customColor18">
            Gửi link, ý tưởng hoặc ảnh từ Telegram — AI tự gom nhóm (Redis debounce), tải ảnh vào Media Library và tạo Draft kèm link xem trước.
          </p>
        </div>
        <span
          className={
            data?.telegram?.isConfigured
              ? 'text-xs font-medium px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
              : 'text-xs font-medium px-2.5 py-1 rounded-full bg-zinc-500/10 text-zinc-400 border border-zinc-500/20'
          }
        >
          {data?.telegram?.isConfigured ? 'Đã kết nối' : 'Chưa cấu hình'}
        </span>
      </div>

      {isLoading ? (
        <div className="text-xs text-textColor/60">Đang tải cấu hình Telegram...</div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="p-3 rounded-lg bg-newBgColor border border-newTableBorder flex items-center justify-between gap-2 flex-wrap">
            <div className="text-xs">
              <span className="text-textColor/60 me-2">Webhook URL:</span>
              <code className="font-mono text-textColor">
                {data?.telegram?.webhookUrl}
              </code>
            </div>
            <button
              type="button"
              onClick={() => {
                if (data?.telegram?.webhookUrl) {
                  copy(data.telegram.webhookUrl);
                  toaster.show('Đã sao chép Telegram Webhook URL!', 'success');
                }
              }}
              className="px-2.5 py-1 rounded bg-btnSimple hover:bg-boxHover border border-newTableBorder text-xs cursor-pointer"
            >
              Sao chép URL
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-textColor/80">
                Bot Token (@BotFather)
              </label>
              <input
                type="password"
                value={tgToken}
                onChange={(e) => setTgToken(e.target.value)}
                placeholder={
                  data?.telegram?.maskedBotToken || '123456789:ABCdef...'
                }
                disabled={!data?.isAdmin}
                className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColor border border-newTableBorder text-textColor"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-textColor/80">
                Webhook Secret Token (Khuyên dùng)
              </label>
              <input
                type="password"
                value={tgSecret}
                onChange={(e) => setTgSecret(e.target.value)}
                placeholder={
                  data?.telegram?.maskedWebhookSecret ||
                  'Chuỗi bí mật (Header X-Telegram-Bot-Api-Secret-Token)'
                }
                disabled={!data?.isAdmin}
                className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColor border border-newTableBorder text-textColor"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-textColor/80">
                Allowed Chat IDs (Bắt buộc — Fail-closed bảo mật)
              </label>
              <input
                type="text"
                value={tgAllowedIds}
                onChange={(e) => setTgAllowedIds(e.target.value)}
                placeholder="VD: 123456789, -100987654321"
                disabled={!data?.isAdmin}
                className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColor border border-newTableBorder text-textColor"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-textColor/80">
                Thời gian gom tin (giây, 1–30s)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={tgDebounce}
                onChange={(e) => setTgDebounce(Number(e.target.value))}
                disabled={!data?.isAdmin}
                className="px-3 py-2 rounded-lg text-xs bg-newBgColor border border-newTableBorder text-textColor"
              />
            </div>
          </div>

          {data?.isAdmin && (
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isRegistering || !data?.telegram?.hasBotToken}
                onClick={handleRegisterTelegramWebhook}
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-btnSimple hover:bg-boxHover border border-newTableBorder text-textColor cursor-pointer disabled:opacity-50"
              >
                {isRegistering
                  ? 'Đang đăng ký...'
                  : 'Đăng ký Webhook với Telegram'}
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveTelegram}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#612BD3] hover:opacity-90 text-white cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Đang lưu...' : 'Lưu Telegram Intake'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const AiProfilePortabilityCard: FC = () => {
  const fetch = useFetch();
  const toaster = useToaster();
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
        toaster.show('Không thể xuất hồ sơ AI.', 'warning');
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
        `Đã xuất hồ sơ (${data.stats?.brands || 0} Brand, ${
          data.stats?.topics || 0
        } chủ đề, ${data.stats?.routines || 0} Routine — KHÔNG chứa API key/secret)!`,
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
      toaster.show('Vui lòng chọn file .md hoặc dán nội dung hồ sơ vào.', 'warning');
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
        toaster.show(err?.message || 'Lỗi khi nhập hồ sơ AI.', 'warning');
        return;
      }
      const result = await res.json();
      setLastResult(result);
      await Promise.all([mutate('/brand-memory'), mutate('/ai-routines')]);
      toaster.show(
        `Đã nhập: +${result.brandsCreated} Brand mới, cập nhật ${result.brandsUpdated} Brand, ${result.topicsSaved} chủ đề, ${result.routinesImported} Routine (tạm dừng mặc định).`,
        'success'
      );
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="border border-newTableBorder rounded-[12px] p-[24px] bg-newBgColorInner flex flex-col gap-[16px]">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="text-[18px] font-semibold text-textColor">
            Sao lưu & Chia sẻ Đội ngũ AI (Export / Import Profile .md)
          </h3>
          <p className="text-[13px] text-customColor18">
            Xuất hoặc nhập cấu hình Brand Memory và AI Routines sang workspace khác dưới dạng Markdown YAML frontmatter. Không bao gồm API key, token hay secrets; mọi Routine nhập vào sẽ ở trạng thái Tạm dừng để đảm bảo an toàn.
          </p>
        </div>

        <button
          type="button"
          disabled={isExporting}
          onClick={handleExport}
          className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#612BD3] hover:opacity-90 text-white cursor-pointer disabled:opacity-50"
        >
          {isExporting ? 'Đang xuất...' : 'Xuất hồ sơ AI (.md)'}
        </button>
      </div>

      <div className="flex flex-col gap-2.5 p-3.5 rounded-xl bg-newBgColor border border-newTableBorder">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-xs font-semibold text-textColor">
            Nhập hồ sơ từ file `.md`:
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
              className="px-3 py-1 rounded-lg text-xs bg-btnSimple hover:bg-boxHover border border-newTableBorder cursor-pointer"
            >
              Chọn file .md từ máy
            </button>
          </div>
        </div>

        <textarea
          rows={4}
          value={markdownInput}
          onChange={(e) => setMarkdownInput(e.target.value)}
          placeholder="Hoặc dán nội dung file postiz-ai-profile.md (bắt đầu bằng --- ... ---) tại đây..."
          className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColorInner border border-newTableBorder text-textColor"
        />

        <div className="flex items-center justify-between gap-2 flex-wrap">
          {lastResult ? (
            <span className="text-xs text-emerald-400">
              Kết quả: +{lastResult.brandsCreated} Brand mới ·{' '}
              {lastResult.brandsUpdated} Brand cập nhật ·{' '}
              {lastResult.topicsSaved} chủ đề · +{lastResult.routinesImported}{' '}
              Routine (Tạm dừng)
            </span>
          ) : (
            <span className="text-[11px] text-textColor/60">
              Mọi API key hoặc secret bị phát hiện sẽ tự động được ẩn/bỏ qua khi nhập.
            </span>
          )}
          <button
            type="button"
            disabled={isImporting || !markdownInput.trim()}
            onClick={handleImport}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50"
          >
            {isImporting ? 'Đang nhập...' : 'Nhập Hồ sơ vào Workspace'}
          </button>
        </div>
      </div>
    </div>
  );
};
