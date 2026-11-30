'use client';

import React, { FC, useEffect, useRef, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import copy from 'copy-to-clipboard';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';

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
              <span>Gửi tin nhanh từ Telegram (Intake Webhook)</span>
              {data?.telegram?.isConfigured ? (
                <span className="inline-flex items-center gap-[5px] px-[8px] py-[2px] rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                  <span className="w-[6px] h-[6px] rounded-full bg-emerald-500 inline-block" />
                  Đã kết nối
                </span>
              ) : (
                <span className="inline-flex items-center gap-[5px] px-[8px] py-[2px] rounded-full text-[11px] font-medium bg-btnSimple text-customColor18 border border-newBorder">
                  <span className="w-[6px] h-[6px] rounded-full bg-customColor18 inline-block" />
                  Chưa cấu hình
                </span>
              )}
            </div>
            <div className="text-[13px] text-customColor18 mt-[2px]">
              Nhận link, ghi chú hoặc ảnh từ điện thoại qua Telegram; AI tự gom nhóm tin gửi liên tiếp, tải ảnh vào Media Library và tạo Draft kèm link xem trước.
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
              Quy trình 4 bước thiết lập nhanh:
            </div>
            <ol className="list-decimal list-inside space-y-0.5">
              <li>Tạo bot trên <code className="font-mono">@BotFather</code> và dán Bot Token.</li>
              <li>Lấy Chat ID cá nhân/nhóm qua <code className="font-mono">@userinfobot</code>.</li>
              <li>Điền Webhook Secret Token và nhấn <strong>Lưu Telegram Intake</strong>.</li>
              <li>Nhấn <strong>Đăng ký Webhook với Telegram</strong> để hoàn tất.</li>
            </ol>
          </div>
          <div className="rounded-[8px] border border-amber-500/30 bg-amber-500/5 px-[14px] py-[10px] text-[12px] text-customColor18 leading-relaxed">
            <div className="font-[600] text-amber-500 mb-1">
              Bảo mật bắt buộc (Fail-closed):
            </div>
            <p>
              Hệ thống từ chối <strong>100% yêu cầu (HTTP 403)</strong> nếu trường{' '}
              <strong>Allowed Chat IDs</strong> bị bỏ trống hoặc tin nhắn đến từ ID lạ. Token bot và Secret được mã hóa AES-256 trước khi lưu vào Database.
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="text-xs text-textColor/60 py-2">
            Đang tải cấu hình Telegram...
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="p-3 rounded-[8px] bg-newBgColorInner border border-newBorder flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs flex items-center gap-2 flex-wrap">
                <span className="text-customColor18 font-medium">Webhook URL:</span>
                <code className="font-mono text-textColor break-all">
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
                className="px-2.5 py-1 rounded bg-btnSimple hover:bg-boxHover border border-newBorder text-xs cursor-pointer"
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
                  className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColorInner border border-newBorder text-textColor"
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
                  className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColorInner border border-newBorder text-textColor"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-textColor/80">
                  Allowed Chat IDs (Ngăn cách bằng dấu phẩy)
                </label>
                <input
                  type="text"
                  value={tgAllowedIds}
                  onChange={(e) => setTgAllowedIds(e.target.value)}
                  placeholder="VD: 123456789, -100987654321"
                  disabled={!data?.isAdmin}
                  className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColorInner border border-newBorder text-textColor"
                />
                <span className="text-[11px] text-customColor18">
                  Chỉ các tài khoản/nhóm trong danh sách này mới có thể gửi lệnh tạo bài.
                </span>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-textColor/80">
                  Cửa sổ gom tin (Debounce, 1–30 giây)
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
                  Đợi thêm {tgDebounce}s sau tin cuối để gộp chữ + nhiều ảnh thành 1 bài hoàn chỉnh.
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
                    ? 'Đang đăng ký...'
                    : 'Đăng ký Webhook với Telegram'}
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSaveTelegram}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#612BD3] hover:bg-[#5520CB] text-white cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? 'Đang lưu...' : 'Lưu Telegram Intake'}
                </button>
              </div>
            ) : (
              <div className="text-xs text-amber-500">
                Chỉ Admin / SuperAdmin mới có quyền chỉnh sửa cấu hình Telegram Intake.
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
              <span>Sao lưu &amp; Chia sẻ Hồ sơ AI (.md)</span>
              <span className="inline-flex items-center gap-[4px] px-[8px] py-[2px] rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                Không xuất Secrets
              </span>
            </div>
            <div className="text-[13px] text-customColor18 mt-[2px]">
              Xuất hoặc nhập cấu hình Brand Memory và AI Routines sang workspace khác dưới dạng tệp Markdown (YAML frontmatter) dùng lại ngay.
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={isExporting}
          onClick={handleExport}
          className="px-4 py-2 rounded-[8px] text-xs font-semibold bg-[#612BD3] hover:bg-[#5520CB] text-white cursor-pointer disabled:opacity-50 shrink-0"
        >
          {isExporting ? 'Đang xuất...' : 'Xuất hồ sơ AI (.md)'}
        </button>
      </div>

      {/* Body */}
      <div className="p-[20px] mobile:p-[14px] flex flex-col gap-[16px]">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px]">
          <div className="rounded-[8px] border border-newBorder bg-newBgColorInner px-[14px] py-[10px] text-customColor18 leading-relaxed">
            <span className="font-[600] text-textColor">Dữ liệu được đóng gói: </span>
            Tên model, chế độ duyệt (`approvalMode`), toàn bộ Brand Profiles &amp; Topics, và kịch bản AI Routines.
          </div>
          <div className="rounded-[8px] border border-newBorder bg-newBgColorInner px-[14px] py-[10px] text-customColor18 leading-relaxed">
            <span className="font-[600] text-textColor">An toàn khi Import: </span>
            Giới hạn 512 KB, tự ẩn mọi API key/token thành <code className="font-mono">«redacted»</code>, và ép mọi Routine về <strong>Tạm dừng</strong>.
          </div>
        </div>

        <div className="flex flex-col gap-2.5 p-3.5 rounded-[10px] bg-newBgColorInner border border-newBorder">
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
                className="px-3 py-1 rounded-lg text-xs bg-btnSimple hover:bg-boxHover border border-newBorder cursor-pointer"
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
            className="px-3 py-2 rounded-lg text-xs font-mono bg-newBgColor border border-newBorder text-textColor"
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
              <span className="text-[11px] text-customColor18">
                Trùng tên Routine sẽ tự bỏ qua; bạn cần gán lại kênh và bật lịch sau khi nhập.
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
    </div>
  );
};
