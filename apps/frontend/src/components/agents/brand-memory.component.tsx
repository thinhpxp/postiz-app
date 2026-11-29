'use client';

import React, { FC, useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';

interface BrandMemoryItem {
  id: string;
  topic: string;
  content: string;
  updatedAt: string;
}

interface BrandMemoryListResponse {
  topics: BrandMemoryItem[];
  limits?: {
    CORE_MAX_LINES: number;
    CORE_MAX_BYTES: number;
    TOPIC_MAX_LINES: number;
    TOPIC_MAX_BYTES: number;
  };
}

const PRESET_TOPICS: Array<{
  id: string;
  label: string;
  desc: string;
  template: string;
}> = [
  {
    id: 'core',
    label: 'Core Brand',
    desc: 'Luôn nạp vào mọi cuộc hội thoại AI (tối đa 200 dòng / 16KB).',
    template: `# Thông tin Thương hiệu\n- Tên thương hiệu:\n- Lĩnh vực / Sản phẩm chính:\n- Đối tượng khách hàng mục tiêu:\n\n# Giọng văn & Phong cách\n- Tông giọng (ví dụ: chuyên nghiệp, gần gũi, thực chiến):\n- Xưng hô mặc định:\n- Độ dài & định dạng ưu tiên:\n\n# Quy tắc bắt buộc / Điều cần tránh\n- Không dùng từ ngữ phóng đại, cam kết ảo.\n- Luôn thêm CTA rõ ràng ở cuối bài.`,
  },
  {
    id: 'products',
    label: 'Sản phẩm / Dịch vụ',
    desc: 'Danh sách sản phẩm, giá bán, USP, link landing page (AI tự đọc khi cần).',
    template: `## Sản phẩm chủ lực\n1. Tên sản phẩm:\n   - Lợi ích nổi bật:\n   - Giá / Ưu đãi:\n   - Link:\n`,
  },
  {
    id: 'tone',
    label: 'Giọng văn & Mẫu câu',
    desc: 'Ví dụ bài viết mẫu, hook ưa thích, cách mở bài và kết bài.',
    template: `## Ví dụ Hook hiệu quả\n- ...\n\n## Từ khóa / Cách diễn đạt đặc trưng\n- ...\n`,
  },
  {
    id: 'hashtags',
    label: 'Hashtags & CTA',
    desc: 'Bộ hashtag chuẩn theo từng kênh và lời kêu gọi hành động.',
    template: `## Hashtag thương hiệu\n#BrandName\n\n## CTA mặc định\n- Inbox hoặc bình luận để được tư vấn chi tiết.\n`,
  },
  {
    id: 'competitors',
    label: 'Đối thủ & Tham chiếu',
    desc: 'Ghi chú định vị khác biệt so với đối thủ hoặc nguồn tham khảo.',
    template: `## Điểm khác biệt cạnh tranh\n- ...\n`,
  },
];

const TOPIC_LABEL_MAP = new Map(PRESET_TOPICS.map((p) => [p.id, p]));

const getUtf8Bytes = (text: string) =>
  typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(text).length
    : text.length;

export const BrandMemorySettingsCard: FC<{
  inModal?: boolean;
}> = ({ inModal = false }) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();

  const { data, mutate, isLoading } = useSWR<BrandMemoryListResponse>(
    '/brand-memory',
    async () => {
      const res = await fetch('/brand-memory');
      return res.json();
    }
  );

  const [activeTopic, setActiveTopic] = useState<string>('core');
  const [content, setContent] = useState<string>('');
  const [showNewTopicInput, setShowNewTopicInput] = useState(false);
  const [newTopicName, setNewTopicName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const savedTopicsMap = useMemo(() => {
    const map = new Map<string, BrandMemoryItem>();
    for (const item of data?.topics || []) {
      map.set(item.topic, item);
    }
    return map;
  }, [data]);

  const allTopicIds = useMemo(() => {
    const ids = new Set<string>(PRESET_TOPICS.map((p) => p.id));
    for (const item of data?.topics || []) {
      ids.add(item.topic);
    }
    return Array.from(ids);
  }, [data]);

  useEffect(() => {
    const existing = savedTopicsMap.get(activeTopic);
    setContent(existing?.content || '');
  }, [activeTopic, savedTopicsMap]);

  const limits = useMemo(() => {
    const isCore = activeTopic === 'core';
    return {
      maxLines: isCore
        ? data?.limits?.CORE_MAX_LINES || 200
        : data?.limits?.TOPIC_MAX_LINES || 500,
      maxBytes: isCore
        ? data?.limits?.CORE_MAX_BYTES || 16 * 1024
        : data?.limits?.TOPIC_MAX_BYTES || 32 * 1024,
    };
  }, [activeTopic, data]);

  const stats = useMemo(() => {
    const lines = content ? content.split(/\r\n|\r|\n/).length : 0;
    const bytes = getUtf8Bytes(content || '');
    const overLimit = lines > limits.maxLines || bytes > limits.maxBytes;
    return { lines, bytes, overLimit };
  }, [content, limits]);

  const existingItem = savedTopicsMap.get(activeTopic);
  const isDirty = (existingItem?.content || '') !== content;
  const topicMeta = TOPIC_LABEL_MAP.get(activeTopic);

  const handleCreateTopic = () => {
    const slug = newTopicName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50);

    if (!slug) {
      toaster.show(
        t('brand_memory_invalid_topic', 'Tên chủ đề không hợp lệ (chỉ dùng chữ, số, dấu -).'),
        'warning'
      );
      return;
    }

    setActiveTopic(slug);
    setNewTopicName('');
    setShowNewTopicInput(false);
  };

  const handleSave = async () => {
    if (stats.overLimit) {
      toaster.show(
        t(
          'brand_memory_over_limit',
          `Nội dung vượt quá giới hạn (${stats.lines}/${limits.maxLines} dòng, ${(
            stats.bytes / 1024
          ).toFixed(1)}/${(limits.maxBytes / 1024).toFixed(0)} KB).`
        ),
        'warning'
      );
      return;
    }

    try {
      setIsSaving(true);
      const res = await fetch(`/brand-memory/${encodeURIComponent(activeTopic)}`, {
        method: 'PUT',
        body: JSON.stringify({ content, mode: 'replace' }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || 'Không thể lưu Brand Memory');
      }

      const result = await res.json();
      await mutate();
      if (result?.content !== undefined) {
        setContent(result.content);
      }

      if (result?.redacted) {
        toaster.show(
          t(
            'brand_memory_saved_redacted',
            'Đã lưu Brand Memory! Một số chuỗi giống API Key/Secret đã được tự động che («redacted»).'
          ),
          'warning'
        );
      } else {
        toaster.show(
          t('brand_memory_saved', `Đã lưu Brand Memory (${activeTopic}) thành công!`),
          'success'
        );
      }
    } catch (err: any) {
      toaster.show(err?.message || 'Lỗi khi lưu Brand Memory', 'warning');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTopic = async () => {
    const ok = await deleteDialog(
      t(
        'brand_memory_delete_confirm',
        `Bạn có chắc muốn xóa toàn bộ nội dung chủ đề "${activeTopic}"?`
      )
    );
    if (!ok) return;

    try {
      setIsDeleting(true);
      const res = await fetch(`/brand-memory/${encodeURIComponent(activeTopic)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error('Không thể xóa chủ đề Brand Memory');
      }
      await mutate();
      setContent('');
      if (!TOPIC_LABEL_MAP.has(activeTopic)) {
        setActiveTopic('core');
      }
      toaster.show(
        t('brand_memory_deleted', `Đã xóa chủ đề "${activeTopic}".`),
        'success'
      );
    } catch (err: any) {
      toaster.show(err?.message || 'Lỗi khi xóa Brand Memory', 'warning');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      className={clsx(
        'rounded-[12px] overflow-hidden',
        !inModal && 'bg-newBgColorInnerInner border border-newBorder'
      )}
    >
      {/* Header */}
      {!inModal && (
        <div className="bg-newBgColorInner px-[20px] mobile:px-[14px] py-[14px] border-b border-newBorder flex items-start justify-between gap-[12px] mobile:flex-col">
          <div className="flex items-start gap-[12px]">
            <div className="w-[38px] h-[38px] rounded-[10px] bg-gradient-to-tr from-[#612BD3] to-[#2563EB] text-white flex items-center justify-center shrink-0 shadow-sm mt-[2px]">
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
                  d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
                />
              </svg>
            </div>
            <div>
              <div className="text-[15px] font-[600] flex items-center gap-[8px] flex-wrap">
                <span>
                  {t('brand_memory_title', 'Bộ nhớ Thương hiệu (Brand Memory)')}
                </span>
                <span className="inline-flex items-center gap-[4px] px-[8px] py-[2px] rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                  {t('brand_memory_secret_guard', 'Tự động lọc Secret')}
                </span>
              </div>
              <div className="text-[13px] text-customColor18 mt-[2px]">
                {t(
                  'brand_memory_desc',
                  'Lưu văn phong, sản phẩm, đối tượng khách hàng và quy tắc thương hiệu để AI tự động áp dụng trong mọi cuộc chat mới.'
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Body */}
      <div className={clsx('flex flex-col gap-[16px]', inModal ? 'p-0' : 'p-[20px] mobile:p-[14px]')}>
        {/* Topic Tabs */}
        <div className="flex flex-col gap-[8px]">
          <div className="flex items-center justify-between gap-[8px] flex-wrap">
            <span className="text-[12px] font-[600] uppercase tracking-wider text-customColor18">
              {t('brand_memory_topics', 'Chủ đề bộ nhớ')}
            </span>
            <button
              type="button"
              onClick={() => setShowNewTopicInput((prev) => !prev)}
              className="text-[12px] font-[600] text-[#612BD3] hover:underline cursor-pointer"
            >
              {showNewTopicInput
                ? t('cancel', 'Đóng')
                : t('add_custom_topic', '+ Thêm chủ đề mới')}
            </button>
          </div>

          {showNewTopicInput && (
            <div className="flex items-center gap-[8px]">
              <input
                type="text"
                value={newTopicName}
                onChange={(e) => setNewTopicName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleCreateTopic();
                  }
                }}
                placeholder="vd: campaigns, faq, pricing..."
                className="flex-1 bg-newBgColorInner border border-newBorder rounded-[8px] px-[12px] py-[7px] text-[13px] text-textColor placeholder:text-customColor18 focus:outline-none focus:border-[#612BD3] font-mono"
              />
              <button
                type="button"
                onClick={handleCreateTopic}
                className="px-[14px] h-[34px] rounded-[8px] bg-[#612BD3] text-white text-[12px] font-[600] cursor-pointer"
              >
                {t('create', 'Tạo')}
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-[6px]">
            {allTopicIds.map((topicId) => {
              const preset = TOPIC_LABEL_MAP.get(topicId);
              const saved = savedTopicsMap.get(topicId);
              const hasContent = !!saved?.content?.trim();

              return (
                <button
                  key={topicId}
                  type="button"
                  onClick={() => setActiveTopic(topicId)}
                  className={clsx(
                    'px-[12px] py-[6px] rounded-[8px] text-[12px] font-[600] transition-colors border flex items-center gap-[6px] cursor-pointer',
                    activeTopic === topicId
                      ? 'bg-[#612BD3] text-white border-[#612BD3]'
                      : 'bg-newBgColorInner text-customColor18 hover:text-textColor hover:bg-boxHover border-newBorder'
                  )}
                >
                  <span>{preset?.label || topicId}</span>
                  {topicId === 'core' && (
                    <span
                      className={clsx(
                        'text-[10px] px-[5px] py-[1px] rounded',
                        activeTopic === topicId
                          ? 'bg-white/20 text-white'
                          : 'bg-[#612BD3]/15 text-[#612BD3]'
                      )}
                    >
                      Always-on
                    </span>
                  )}
                  {hasContent && (
                    <span
                      className={clsx(
                        'w-[6px] h-[6px] rounded-full',
                        activeTopic === topicId ? 'bg-emerald-300' : 'bg-emerald-500'
                      )}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Topic info + Template helper */}
        <div className="flex items-center justify-between gap-[8px] flex-wrap text-[12px] text-customColor18">
          <span>
            {topicMeta?.desc ||
              t(
                'brand_memory_custom_topic_desc',
                `Chủ đề "${activeTopic}" — AI đọc theo nhu cầu qua readBrandMemoryTool.`
              )}
          </span>
          {!content.trim() && topicMeta?.template && (
            <button
              type="button"
              onClick={() => setContent(topicMeta.template)}
              className="text-[12px] font-[600] text-[#612BD3] hover:underline cursor-pointer shrink-0"
            >
              {t('insert_template', 'Điền mẫu gợi ý')}
            </button>
          )}
        </div>

        {/* Editor */}
        {isLoading ? (
          <div className="h-[220px] flex items-center justify-center border border-newBorder rounded-[8px] bg-newBgColorInner text-[13px] text-customColor18">
            {t('loading', 'Đang tải...')}
          </div>
        ) : (
          <div className="flex flex-col gap-[6px]">
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={11}
              placeholder={
                topicMeta?.template ||
                'Nhập thông tin thương hiệu bằng Markdown...'
              }
              className={clsx(
                'w-full bg-newBgColorInner border rounded-[8px] p-[14px] text-[13px] text-textColor placeholder:text-customColor18/60 focus:outline-none font-mono leading-[1.6] resize-y min-h-[220px]',
                stats.overLimit
                  ? 'border-red-500 focus:border-red-500'
                  : 'border-newBorder focus:border-[#612BD3]'
              )}
            />
            <div className="flex items-center justify-between gap-[12px] text-[11px] flex-wrap">
              <span className="text-customColor18">
                {t(
                  'brand_memory_redaction_note',
                  'Mọi API Key / Password / Token (sk-..., AIza..., Bearer ...) đều tự động chuyển thành «redacted».'
                )}
              </span>
              <span
                className={clsx(
                  'font-mono',
                  stats.overLimit ? 'text-red-500 font-semibold' : 'text-customColor18'
                )}
              >
                {stats.lines}/{limits.maxLines} dòng · {(stats.bytes / 1024).toFixed(1)}/
                {(limits.maxBytes / 1024).toFixed(0)} KB
              </span>
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="pt-[8px] border-t border-newBorder flex items-center justify-between gap-[12px] flex-wrap">
          {existingItem ? (
            <button
              type="button"
              onClick={handleDeleteTopic}
              disabled={isDeleting}
              className="px-[14px] h-[36px] bg-red-500/10 text-red-500 hover:bg-red-500/20 border border-red-500/20 transition-colors rounded-[8px] text-[13px] font-[600] cursor-pointer disabled:opacity-50"
            >
              {isDeleting
                ? t('deleting', 'Đang xóa...')
                : t('delete_topic', 'Xóa chủ đề')}
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || stats.overLimit || (!isDirty && !!existingItem)}
            className="px-[18px] h-[36px] bg-[#612BD3] hover:bg-[#5520CB] text-white transition-colors rounded-[8px] text-[13px] font-[600] flex items-center gap-[6px] cursor-pointer disabled:opacity-50 shadow-sm"
          >
            {isSaving ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>{t('saving', 'Đang lưu...')}</span>
              </>
            ) : (
              <span>{t('save_brand_memory', 'Lưu Brand Memory')}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export const BrandMemoryModal: FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const t = useT();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-newBgColor border border-newTableBorder rounded-2xl p-6 max-w-2xl w-full shadow-2xl relative max-h-[90vh] overflow-y-auto">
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
                  d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
                />
              </svg>
            </div>
            <div>
              <h3 className="font-semibold text-base text-textColor">
                {t('brand_memory_title', 'Bộ nhớ Thương hiệu (Brand Memory)')}
              </h3>
              <p className="text-xs text-textColor/60">
                {t(
                  'brand_memory_modal_desc',
                  'Ngữ cảnh thương hiệu được nạp tự động cho Agent trong các cuộc hội thoại.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-textColor/50 hover:text-textColor p-1.5 rounded-lg hover:bg-boxHover transition-all cursor-pointer"
          >
            <svg
              className="w-4 h-4"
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

        <BrandMemorySettingsCard inModal={true} />
      </div>
    </div>
  );
};

