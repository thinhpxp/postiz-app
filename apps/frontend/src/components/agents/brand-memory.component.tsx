'use client';

import React, { FC, useCallback, useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';

export interface BrandMemoryItem {
  id: string;
  brandId: string;
  topic: string;
  title?: string | null;
  content: string;
  updatedAt: string;
}

export interface BrandProfileItem {
  id: string;
  organizationId: string;
  slug: string;
  name: string;
  description?: string | null;
  isDefault: boolean;
  integrationIds: string[];
  memories: BrandMemoryItem[];
  updatedAt: string;
}

export interface BrandMemoryListResponse {
  brands: BrandProfileItem[];
  limits?: {
    CORE_MAX_LINES: number;
    CORE_MAX_BYTES: number;
    TOPIC_MAX_LINES: number;
    TOPIC_MAX_BYTES: number;
  };
}

interface IntegrationSummary {
  id: string;
  name: string;
  customName?: string;
  identifier: string;
  picture?: string;
  disabled?: boolean;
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
    desc: 'Thông tin cốt lõi luôn nạp đầu tiên khi chọn Brand này (tối đa 200 dòng / 16KB).',
    template: `# Thông tin Thương hiệu\n- Tên thương hiệu:\n- Lĩnh vực / Sản phẩm chính:\n- Đối tượng khách hàng mục tiêu:\n\n# Giọng văn & Phong cách\n- Tông giọng (vd: chuyên nghiệp, gần gũi, thực chiến):\n- Xưng hô mặc định:\n- Độ dài & định dạng ưu tiên:\n\n# Quy tắc bắt buộc / Điều cần tránh\n- Không dùng từ ngữ phóng đại, cam kết ảo.\n- Luôn thêm CTA rõ ràng ở cuối bài.`,
  },
  {
    id: 'products',
    label: 'Sản phẩm / Dịch vụ',
    desc: 'Danh sách sản phẩm, giá bán, USP, link landing page thuộc Brand này.',
    template: `## Sản phẩm / Dịch vụ chủ lực\n1. Tên sản phẩm:\n   - Lợi ích nổi bật:\n   - Giá / Ưu đãi:\n   - Link:\n`,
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

const normalizeVietnameseSlug = (input: string) =>
  input
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);

const getUtf8Bytes = (text: string) =>
  typeof TextEncoder !== 'undefined'
    ? new TextEncoder().encode(text).length
    : text.length;

export const BrandMemorySettingsCard: FC<{
  inModal?: boolean;
  initialBrandId?: string;
}> = ({ inModal = false, initialBrandId }) => {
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

  const loadIntegrations = useCallback(async () => {
    try {
      const res = await fetch('/integrations/list');
      const json = await res.json();
      return (json?.integrations || []) as IntegrationSummary[];
    } catch {
      return [];
    }
  }, [fetch]);

  const { data: integrations = [] } = useSWR<IntegrationSummary[]>(
    'integrations',
    loadIntegrations,
    { fallbackData: [] }
  );

  const brands = useMemo(() => data?.brands || [], [data]);

  const [selectedBrandId, setSelectedBrandId] = useState<string>('');
  const [activeTopic, setActiveTopic] = useState<string>('core');
  const [content, setContent] = useState<string>('');

  // Create brand state
  const [showNewBrand, setShowNewBrand] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [isCreatingBrand, setIsCreatingBrand] = useState(false);

  // Rename brand state
  const [isRenamingBrand, setIsRenamingBrand] = useState(false);
  const [renameValue, setRenameValue] = useState('');

  // Custom topic inside active brand
  const [showNewTopicInput, setShowNewTopicInput] = useState(false);
  const [newTopicName, setNewTopicName] = useState('');
  const [customTopicTitles, setCustomTopicTitles] = useState<
    Record<string, Record<string, string>>
  >({});

  // Action flags
  const [isSavingBrandMeta, setIsSavingBrandMeta] = useState(false);
  const [isSavingTopic, setIsSavingTopic] = useState(false);
  const [isDeletingTopic, setIsDeletingTopic] = useState(false);

  // Keep selectedBrandId synced cleanly
  useEffect(() => {
    if (!brands.length) return;
    if (
      initialBrandId &&
      initialBrandId !== 'auto' &&
      initialBrandId !== 'none' &&
      brands.some((b) => b.id === initialBrandId) &&
      !selectedBrandId
    ) {
      setSelectedBrandId(initialBrandId);
      return;
    }
    if (!selectedBrandId || !brands.some((b) => b.id === selectedBrandId)) {
      const def = brands.find((b) => b.isDefault) || brands[0];
      setSelectedBrandId(def.id);
    }
  }, [brands, initialBrandId, selectedBrandId]);

  const activeBrand = useMemo(
    () => brands.find((b) => b.id === selectedBrandId) || brands[0] || null,
    [brands, selectedBrandId]
  );

  const savedTopicsMap = useMemo(() => {
    const map = new Map<string, BrandMemoryItem>();
    for (const item of activeBrand?.memories || []) {
      map.set(item.topic, item);
    }
    return map;
  }, [activeBrand]);

  const allTopicIds = useMemo(() => {
    const ids = new Set<string>(PRESET_TOPICS.map((p) => p.id));
    for (const item of activeBrand?.memories || []) {
      ids.add(item.topic);
    }
    if (activeBrand) {
      for (const topicId of Object.keys(
        customTopicTitles[activeBrand.id] || {}
      )) {
        ids.add(topicId);
      }
    }
    return Array.from(ids);
  }, [activeBrand, customTopicTitles]);

  useEffect(() => {
    const existing = savedTopicsMap.get(activeTopic);
    setContent(existing?.content || '');
  }, [activeBrand?.id, activeTopic, savedTopicsMap]);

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

  const existingTopicItem = savedTopicsMap.get(activeTopic);
  const isDirty = (existingTopicItem?.content || '') !== content;
  const topicMeta = TOPIC_LABEL_MAP.get(activeTopic);

  const handleCreateBrand = async () => {
    const name = newBrandName.trim();
    if (!name) {
      toaster.show(
        t('brand_name_required', 'Vui lòng nhập tên Brand Profile.'),
        'warning'
      );
      return;
    }

    try {
      setIsCreatingBrand(true);
      const res = await fetch('/brand-memory/brands', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.message || 'Không thể tạo Brand Profile');
      }
      const created = await res.json();
      await mutate();
      if (created?.id) {
        setSelectedBrandId(created.id);
        setActiveTopic('core');
      }
      setNewBrandName('');
      setShowNewBrand(false);
      toaster.show(
        t('brand_created', `Đã tạo Brand "${name}".`),
        'success'
      );
    } catch (err: any) {
      toaster.show(err?.message || 'Lỗi khi tạo Brand', 'warning');
    } finally {
      setIsCreatingBrand(false);
    }
  };

  const handleUpdateBrandMeta = async (payload: {
    name?: string;
    isDefault?: boolean;
    integrationIds?: string[];
  }) => {
    if (!activeBrand) return;
    try {
      setIsSavingBrandMeta(true);
      const res = await fetch(`/brand-memory/brands/${activeBrand.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.message || 'Không thể cập nhật Brand');
      }
      await mutate();
      setIsRenamingBrand(false);
      toaster.show(t('brand_updated', 'Đã cập nhật Brand Profile.'), 'success');
    } catch (err: any) {
      toaster.show(err?.message || 'Lỗi cập nhật Brand', 'warning');
    } finally {
      setIsSavingBrandMeta(false);
    }
  };

  const handleToggleIntegration = async (integrationId: string) => {
    if (!activeBrand) return;
    const current = new Set(activeBrand.integrationIds || []);
    if (current.has(integrationId)) {
      current.delete(integrationId);
    } else {
      current.add(integrationId);
    }
    await handleUpdateBrandMeta({ integrationIds: Array.from(current) });
  };

  const handleDeleteBrand = async () => {
    if (!activeBrand) return;
    const ok = await deleteDialog(
      t(
        'brand_delete_confirm',
        `Xóa Brand "${activeBrand.name}" và toàn bộ chủ đề bên trong?`
      )
    );
    if (!ok) return;

    try {
      setIsSavingBrandMeta(true);
      const res = await fetch(`/brand-memory/brands/${activeBrand.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error('Không thể xóa Brand');
      }
      setSelectedBrandId('');
      await mutate();
      toaster.show(
        t('brand_deleted', `Đã xóa Brand "${activeBrand.name}".`),
        'success'
      );
    } catch (err: any) {
      toaster.show(err?.message || 'Lỗi khi xóa Brand', 'warning');
    } finally {
      setIsSavingBrandMeta(false);
    }
  };

  const getTopicDisplayLabel = (topicId: string) => {
    const preset = TOPIC_LABEL_MAP.get(topicId);
    if (preset) return preset.label;
    const savedTitle = activeBrand?.memories?.find(
      (m) => m.topic === topicId
    )?.title;
    const draftTitle = activeBrand
      ? customTopicTitles[activeBrand.id]?.[topicId]
      : undefined;
    return savedTitle || draftTitle || topicId;
  };

  const handleCreateTopic = () => {
    const rawTitle = newTopicName.trim().slice(0, 80);
    const slug = normalizeVietnameseSlug(rawTitle);

    if (!slug) {
      toaster.show(
        t(
          'brand_memory_invalid_topic',
          'Tên chủ đề con không hợp lệ (cần ít nhất 1 chữ cái hoặc số).'
        ),
        'warning'
      );
      return;
    }

    if (activeBrand && rawTitle && !TOPIC_LABEL_MAP.has(slug)) {
      setCustomTopicTitles((prev) => ({
        ...prev,
        [activeBrand.id]: {
          ...(prev[activeBrand.id] || {}),
          [slug]: rawTitle,
        },
      }));
    }

    setActiveTopic(slug);
    setNewTopicName('');
    setShowNewTopicInput(false);
  };

  const handleSaveTopic = async () => {
    if (!activeBrand) return;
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

    const customTitle = TOPIC_LABEL_MAP.has(activeTopic)
      ? undefined
      : activeBrand.memories?.find((m) => m.topic === activeTopic)?.title ||
        customTopicTitles[activeBrand.id]?.[activeTopic];
    const displayLabel = getTopicDisplayLabel(activeTopic);

    try {
      setIsSavingTopic(true);
      const res = await fetch(
        `/brand-memory/brands/${activeBrand.id}/topics/${encodeURIComponent(
          activeTopic
        )}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            content,
            ...(customTitle ? { title: customTitle } : {}),
            mode: 'replace',
          }),
        }
      );

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || 'Không thể lưu nội dung');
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
            'Đã lưu! Một số chuỗi giống API Key/Secret đã được tự động che («redacted»).'
          ),
          'warning'
        );
      } else {
        toaster.show(
          t(
            'brand_memory_saved',
            `Đã lưu [${activeBrand.name} → ${displayLabel}] thành công!`
          ),
          'success'
        );
      }
    } catch (err: any) {
      toaster.show(err?.message || 'Lỗi khi lưu Brand Memory', 'warning');
    } finally {
      setIsSavingTopic(false);
    }
  };

  const handleDeleteTopic = async () => {
    if (!activeBrand) return;
    const displayLabel = getTopicDisplayLabel(activeTopic);
    const ok = await deleteDialog(
      t(
        'brand_memory_delete_confirm',
        `Xóa nội dung chủ đề "${displayLabel}" trong Brand "${activeBrand.name}"?`
      )
    );
    if (!ok) return;

    try {
      setIsDeletingTopic(true);
      const res = await fetch(
        `/brand-memory/brands/${activeBrand.id}/topics/${encodeURIComponent(
          activeTopic
        )}`,
        { method: 'DELETE' }
      );
      if (!res.ok) {
        throw new Error('Không thể xóa chủ đề');
      }
      await mutate();
      setContent('');
      setCustomTopicTitles((prev) => {
        const currentBrandTopics = { ...(prev[activeBrand.id] || {}) };
        delete currentBrandTopics[activeTopic];
        return { ...prev, [activeBrand.id]: currentBrandTopics };
      });
      if (!TOPIC_LABEL_MAP.has(activeTopic)) {
        setActiveTopic('core');
      }
      toaster.show(
        t('brand_memory_deleted', `Đã xóa chủ đề "${displayLabel}".`),
        'success'
      );
    } catch (err: any) {
      toaster.show(err?.message || 'Lỗi khi xóa chủ đề', 'warning');
    } finally {
      setIsDeletingTopic(false);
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
                  {t('brand_memory_title', 'Hồ sơ Thương hiệu (Brand Memory)')}
                </span>
                <span className="inline-flex items-center gap-[4px] px-[8px] py-[2px] rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                  {t('brand_memory_secret_guard', 'Tự động lọc Secret')}
                </span>
              </div>
              <div className="text-[13px] text-customColor18 mt-[2px]">
                {t(
                  'brand_memory_desc_v2',
                  'Tạo nhiều hồ sơ Brand riêng biệt (mỗi Brand gồm Core Brand, Sản phẩm, Giọng văn, Hashtags...) và gắn với từng kênh đăng.'
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Body */}
      <div
        className={clsx(
          'flex flex-col gap-[16px]',
          inModal ? 'p-0' : 'p-[20px] mobile:p-[14px]'
        )}
      >
        {/* LEVEL 1: Brand Profiles Switcher */}
        <div className="flex flex-col gap-[10px] p-[12px] rounded-[10px] bg-newBgColorInner border border-newBorder">
          <div className="flex items-center justify-between gap-[8px] flex-wrap">
            <span className="text-[12px] font-[600] uppercase tracking-wider text-customColor18">
              {t('brand_profiles', '1. Chọn Hồ sơ Brand')}
            </span>
            <button
              type="button"
              onClick={() => setShowNewBrand((p) => !p)}
              className="text-[12px] font-[600] text-[#612BD3] hover:underline cursor-pointer"
            >
              {showNewBrand
                ? t('cancel', 'Đóng')
                : t('create_brand_profile', '+ Tạo Brand mới')}
            </button>
          </div>

          {showNewBrand && (
            <div className="flex items-center gap-[8px]">
              <input
                type="text"
                value={newBrandName}
                onChange={(e) => setNewBrandName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleCreateBrand();
                  }
                }}
                placeholder="Tên thương hiệu / dự án (vd: sapnhap.org, Brand B...)"
                className="flex-1 bg-newBgColor border border-newBorder rounded-[8px] px-[12px] py-[7px] text-[13px] text-textColor placeholder:text-customColor18 focus:outline-none focus:border-[#612BD3]"
              />
              <button
                type="button"
                disabled={isCreatingBrand}
                onClick={handleCreateBrand}
                className="px-[14px] h-[34px] rounded-[8px] bg-[#612BD3] text-white text-[12px] font-[600] cursor-pointer disabled:opacity-50"
              >
                {isCreatingBrand ? '...' : t('create', 'Tạo Brand')}
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-[8px]">
            {brands.map((brand) => {
              const isSelected = activeBrand?.id === brand.id;
              const nonEmptyCount = (brand.memories || []).filter((m) =>
                m.content?.trim()
              ).length;
              return (
                <button
                  key={brand.id}
                  type="button"
                  onClick={() => {
                    setSelectedBrandId(brand.id);
                    setIsRenamingBrand(false);
                  }}
                  className={clsx(
                    'px-[12px] py-[7px] rounded-[8px] text-[13px] font-[600] border transition-all flex items-center gap-[8px] cursor-pointer',
                    isSelected
                      ? 'bg-[#612BD3] text-white border-[#612BD3] shadow-sm'
                      : 'bg-newBgColor text-textColor hover:bg-boxHover border-newBorder'
                  )}
                >
                  <span>{brand.name}</span>
                  {brand.isDefault && (
                    <span
                      className={clsx(
                        'text-[10px] px-[6px] py-[1px] rounded-full font-medium',
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-500/15 text-emerald-500'
                      )}
                    >
                      Mặc định
                    </span>
                  )}
                  <span
                    className={clsx(
                      'text-[11px] font-mono',
                      isSelected ? 'text-white/75' : 'text-customColor18'
                    )}
                  >
                    ({nonEmptyCount})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Active Brand Controls + Channel Binding */}
          {activeBrand && (
            <div className="pt-[10px] border-t border-newBorder/70 flex flex-col gap-[10px]">
              <div className="flex items-center justify-between gap-[8px] flex-wrap">
                {isRenamingBrand ? (
                  <div className="flex items-center gap-[6px] flex-1 min-w-[200px]">
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          if (renameValue.trim()) {
                            handleUpdateBrandMeta({ name: renameValue.trim() });
                          }
                        }
                      }}
                      className="flex-1 bg-newBgColor border border-[#612BD3] rounded-[6px] px-[10px] py-[4px] text-[13px] text-textColor focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isSavingBrandMeta}
                      onClick={() =>
                        renameValue.trim() &&
                        handleUpdateBrandMeta({ name: renameValue.trim() })
                      }
                      className="px-[10px] h-[28px] rounded-[6px] bg-[#612BD3] text-white text-[12px] font-[600] cursor-pointer"
                    >
                      Lưu
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRenamingBrand(false)}
                      className="px-[8px] h-[28px] rounded-[6px] bg-btnSimple text-customColor18 text-[12px] cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-[8px] text-[12px] text-customColor18 flex-wrap">
                    <span>
                      Slug:{' '}
                      <code className="font-mono text-textColor bg-newBgColor px-[6px] py-[2px] rounded border border-newBorder">
                        {activeBrand.slug}
                      </code>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setRenameValue(activeBrand.name);
                        setIsRenamingBrand(true);
                      }}
                      className="text-[#612BD3] hover:underline font-medium cursor-pointer"
                    >
                      Đổi tên
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-[8px]">
                  {!activeBrand.isDefault && (
                    <button
                      type="button"
                      disabled={isSavingBrandMeta}
                      onClick={() => handleUpdateBrandMeta({ isDefault: true })}
                      className="px-[10px] h-[28px] rounded-[6px] bg-btnSimple hover:bg-boxHover text-textColor text-[12px] font-[500] border border-newBorder cursor-pointer"
                    >
                      Đặt làm mặc định
                    </button>
                  )}
                  {brands.length > 1 && (
                    <button
                      type="button"
                      disabled={isSavingBrandMeta}
                      onClick={handleDeleteBrand}
                      className="px-[10px] h-[28px] rounded-[6px] bg-red-500/10 hover:bg-red-500/20 text-red-500 text-[12px] font-[500] border border-red-500/20 cursor-pointer"
                    >
                      Xóa Brand
                    </button>
                  )}
                </div>
              </div>

              {/* Channel Auto-Binding */}
              {integrations.length > 0 && (
                <div className="flex flex-col gap-[6px]">
                  <span className="text-[11px] text-customColor18">
                    {t(
                      'brand_channel_binding',
                      'Kênh áp dụng tự động (tùy chọn — khi chọn kênh ở /agents sẽ tự nạp Brand này):'
                    )}
                  </span>
                  <div className="flex flex-wrap gap-[6px]">
                    {integrations.map((ch) => {
                      const bound = (activeBrand.integrationIds || []).includes(
                        ch.id
                      );
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          disabled={isSavingBrandMeta}
                          onClick={() => handleToggleIntegration(ch.id)}
                          className={clsx(
                            'px-[10px] py-[4px] rounded-full text-[11px] font-[500] border transition-all flex items-center gap-[5px] cursor-pointer',
                            bound
                              ? 'bg-[#612BD3]/15 text-[#612BD3] border-[#612BD3]'
                              : 'bg-newBgColor text-customColor18 hover:text-textColor border-newBorder'
                          )}
                        >
                          <span className="uppercase text-[10px] opacity-70">
                            {ch.identifier}
                          </span>
                          <span>{ch.customName || ch.name}</span>
                          {bound && <span>✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* LEVEL 2: Topics inside Selected Brand */}
        <div className="flex flex-col gap-[8px]">
          <div className="flex items-center justify-between gap-[8px] flex-wrap">
            <span className="text-[12px] font-[600] uppercase tracking-wider text-customColor18">
              {t('brand_memory_topics', `2. Chủ đề bên trong "${activeBrand?.name || '...'}"`)}
            </span>
            <button
              type="button"
              onClick={() => setShowNewTopicInput((prev) => !prev)}
              className="text-[12px] font-[600] text-[#612BD3] hover:underline cursor-pointer"
            >
              {showNewTopicInput
                ? t('cancel', 'Đóng')
                : t('add_custom_topic', '+ Thêm chủ đề con')}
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
                placeholder="vd: Nguồn quy định nhà nước, Bảng giá..."
                className="flex-1 bg-newBgColorInner border border-newBorder rounded-[8px] px-[12px] py-[7px] text-[13px] text-textColor placeholder:text-customColor18 focus:outline-none focus:border-[#612BD3]"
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
              const saved = savedTopicsMap.get(topicId);
              const hasContent = !!saved?.content?.trim();

              return (
                <button
                  key={topicId}
                  type="button"
                  title={topicId}
                  onClick={() => setActiveTopic(topicId)}
                  className={clsx(
                    'px-[12px] py-[6px] rounded-[8px] text-[12px] font-[600] transition-colors border flex items-center gap-[6px] cursor-pointer',
                    activeTopic === topicId
                      ? 'bg-[#612BD3] text-white border-[#612BD3]'
                      : 'bg-newBgColorInner text-customColor18 hover:text-textColor hover:bg-boxHover border-newBorder'
                  )}
                >
                  <span>{getTopicDisplayLabel(topicId)}</span>
                  {topicId === 'core' && (
                    <span
                      className={clsx(
                        'text-[10px] px-[5px] py-[1px] rounded',
                        activeTopic === topicId
                          ? 'bg-white/20 text-white'
                          : 'bg-[#612BD3]/15 text-[#612BD3]'
                      )}
                    >
                      Core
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

        {/* Topic description + Template helper */}
        <div className="flex items-center justify-between gap-[8px] flex-wrap text-[12px] text-customColor18">
          <span>
            {topicMeta?.desc ||
              `Chủ đề con "${getTopicDisplayLabel(activeTopic)}" thuộc Brand "${activeBrand?.name || ''}".`}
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
              rows={10}
              placeholder={
                topicMeta?.template ||
                'Nhập thông tin thương hiệu bằng Markdown...'
              }
              className={clsx(
                'w-full bg-newBgColorInner border rounded-[8px] p-[14px] text-[13px] text-textColor placeholder:text-customColor18/60 focus:outline-none font-mono leading-[1.6] resize-y min-h-[200px]',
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
          {existingTopicItem ? (
            <button
              type="button"
              onClick={handleDeleteTopic}
              disabled={isDeletingTopic}
              className="px-[14px] h-[36px] bg-red-500/10 text-red-500 hover:bg-red-500/20 border border-red-500/20 transition-colors rounded-[8px] text-[13px] font-[600] cursor-pointer disabled:opacity-50"
            >
              {isDeletingTopic
                ? t('deleting', 'Đang xóa...')
                : t('delete_topic', 'Xóa chủ đề này')}
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={handleSaveTopic}
            disabled={isSavingTopic || stats.overLimit || (!isDirty && !!existingTopicItem)}
            className="px-[18px] h-[36px] bg-[#612BD3] hover:bg-[#5520CB] text-white transition-colors rounded-[8px] text-[13px] font-[600] flex items-center gap-[6px] cursor-pointer disabled:opacity-50 shadow-sm"
          >
            {isSavingTopic ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>{t('saving', 'Đang lưu...')}</span>
              </>
            ) : (
              <span>
                {t('save_brand_memory', `Lưu ${activeTopic}`)}
              </span>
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
  initialBrandId?: string;
}> = ({ isOpen, onClose, initialBrandId }) => {
  const t = useT();
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-newBgColor border border-newTableBorder rounded-2xl p-6 max-w-3xl w-full shadow-2xl relative max-h-[90vh] overflow-y-auto">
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
                {t('brand_memory_title', 'Hồ sơ Thương hiệu (Brand Memory)')}
              </h3>
              <p className="text-xs text-textColor/60">
                {t(
                  'brand_memory_modal_desc',
                  'Quản lý nhiều hồ sơ Brand và các chủ đề (Core Brand, Sản phẩm, Giọng văn, Hashtags...).'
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

        <BrandMemorySettingsCard inModal={true} initialBrandId={initialBrandId} />
      </div>
    </div>
  );
};
