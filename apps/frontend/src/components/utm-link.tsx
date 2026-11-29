import React, { FC, useCallback, useEffect, useMemo, useState } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import useSWR from 'swr';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { Button } from '@gitroom/react/form/button';
import { useLaunchStore } from '@gitroom/frontend/components/new-launch/store';

export const UtmLinkBox: FC<{
  editor: any;
}> = ({ editor }) => {
  const modals = useModals();
  const currentIntegrationId = useLaunchStore((state) => state.current);

  const insertTrackableUrl = useCallback(
    (url: string) => {
      if (!editor) return;
      editor?.commands?.insertContent(url);
      editor?.commands?.focus();
    },
    [editor]
  );

  const openUtmModal = useCallback(() => {
    modals.openModal({
      title: '🔗 Chèn Link Bài Viết Gắn Mã UTM',
      withCloseButton: true,
      children: (close) => (
        <UtmLinkModal
          currentChannelId={currentIntegrationId}
          onInsert={insertTrackableUrl}
          close={close}
        />
      ),
    });
  }, [modals, currentIntegrationId, insertTrackableUrl]);

  return (
    <div
      onClick={openUtmModal}
      data-tooltip-id="tooltip"
      data-tooltip-content="Chèn Link UTM (Đo lường chuyển đổi)"
      className="select-none cursor-pointer rounded-[6px] mobile:rounded-[8px] w-[30px] h-[30px] mobile:w-[40px] mobile:h-[40px] bg-newColColor mobile:bg-newSettings flex justify-center items-center hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="16"
        height="16"
        className="mobile:w-[20px] mobile:h-[20px] text-purple-600 dark:text-purple-400"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      </svg>
    </div>
  );
};

export const UtmLinkModal: FC<{
  currentChannelId?: string;
  onInsert: (url: string) => void;
  close: () => void;
}> = ({ currentChannelId, onInsert, close }) => {
  const fetch = useFetch();
  const [targetUrl, setTargetUrl] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [campaign, setCampaign] = useState('');

  const loadPresets = useCallback(async () => {
    try {
      const res = await (await fetch('/utm-presets')).json();
      return Array.isArray(res) ? res : [];
    } catch {
      return [];
    }
  }, [fetch]);

  const { data: presets } = useSWR('utm-presets', loadPresets);

  // Auto-select preset when presets are loaded
  useEffect(() => {
    if (Array.isArray(presets) && presets.length > 0 && !selectedPresetId) {
      // 1. Try to match current channel
      const channelMatched = currentChannelId
        ? presets.find((p: any) => p.channelId === currentChannelId)
        : null;

      if (channelMatched) {
        setSelectedPresetId(channelMatched.id);
        setCampaign(channelMatched.utmCampaignDefault || 'daily_share');
        return;
      }

      // 2. Try default preset
      const defaultPreset = presets.find((p: any) => p.isDefault);
      if (defaultPreset) {
        setSelectedPresetId(defaultPreset.id);
        setCampaign(defaultPreset.utmCampaignDefault || 'daily_share');
        return;
      }

      // 3. Fallback to first
      setSelectedPresetId(presets[0].id);
      setCampaign(presets[0].utmCampaignDefault || 'daily_share');
    }
  }, [presets, currentChannelId, selectedPresetId]);

  const activePreset = useMemo(() => {
    if (!Array.isArray(presets)) return null;
    return presets.find((p: any) => p.id === selectedPresetId) || null;
  }, [presets, selectedPresetId]);

  const handlePresetChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const pId = e.target.value;
    setSelectedPresetId(pId);
    const p = presets?.find((x: any) => x.id === pId);
    if (p) {
      setCampaign(p.utmCampaignDefault || 'daily_share');
    }
  };

  const finalUrl = useMemo(() => {
    let cleanUrl = targetUrl.trim();
    if (!cleanUrl) return '';
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      cleanUrl = `https://${cleanUrl}`;
    }

    if (!activePreset) return cleanUrl;

    const utmParams = new URLSearchParams();
    if (activePreset.utmSource) utmParams.set('utm_source', activePreset.utmSource);
    if (activePreset.utmMedium) utmParams.set('utm_medium', activePreset.utmMedium);
    if (campaign.trim()) utmParams.set('utm_campaign', campaign.trim());

    const separator = cleanUrl.includes('?') ? '&' : '?';
    return `${cleanUrl}${separator}${utmParams.toString()}`;
  }, [targetUrl, activePreset, campaign]);

  const handleConfirm = () => {
    if (!finalUrl) return;
    onInsert(finalUrl);
    close();
  };

  return (
    <div className="flex flex-col gap-4 pt-1 text-sm">
      <div>
        <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1.5">
          Link bài viết gốc (Target URL) <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          value={targetUrl}
          onChange={(e) => setTargetUrl(e.target.value)}
          placeholder="https://sapnhap.org/bai-viet-moi/..."
          className="w-full bg-white dark:bg-sixth border border-gray-300 dark:border-fifth rounded-md px-3 py-2 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500/30 focus:border-purple-500 transition-all text-sm"
          autoFocus
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1.5">
          Chọn Mẫu UTM (Preset theo kênh / đối tượng) <span className="text-red-500">*</span>
        </label>
        {Array.isArray(presets) && presets.length > 0 ? (
          <select
            value={selectedPresetId}
            onChange={handlePresetChange}
            className="w-full bg-white dark:bg-sixth border border-gray-300 dark:border-fifth rounded-md px-3 py-2 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-purple-500/30 focus:border-purple-500 transition-all text-sm"
          >
            {presets.map((p: any) => (
              <option key={p.id} value={p.id} className="bg-white dark:bg-gray-800 text-gray-900 dark:text-white">
                {p.name} ({p.utmSource} / {p.utmMedium})
              </option>
            ))}
          </select>
        ) : (
          <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 dark:text-yellow-400 dark:bg-yellow-500/10 dark:border-yellow-500/20 p-2.5 rounded-md">
            Chưa có Mẫu UTM nào. Vui lòng vào Cài đặt (Settings) -&gt; UTM Presets để tạo mẫu trước.
          </div>
        )}
      </div>

      {activePreset && (
        <div className="bg-gray-100 border border-gray-200 dark:bg-black/30 dark:border-white/10 rounded-md p-2.5 text-xs flex gap-4 text-gray-700 dark:text-gray-300">
          <div>
            <span className="text-gray-500 dark:text-gray-400">utm_source: </span>
            <span className="text-purple-700 dark:text-purple-300 font-mono font-medium">{activePreset.utmSource}</span>
          </div>
          <div>
            <span className="text-gray-500 dark:text-gray-400">utm_medium: </span>
            <span className="text-blue-700 dark:text-blue-300 font-mono font-medium">{activePreset.utmMedium}</span>
          </div>
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-gray-800 dark:text-gray-200 mb-1.5">
          Tên Chiến dịch (utm_campaign)
        </label>
        <input
          type="text"
          value={campaign}
          onChange={(e) => setCampaign(e.target.value)}
          placeholder="daily_share, recruitment, event..."
          className="w-full bg-white dark:bg-sixth border border-gray-300 dark:border-fifth rounded-md px-3 py-2 text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-purple-500/30 focus:border-purple-500 transition-all text-sm"
        />
      </div>

      {finalUrl && (
        <div className="bg-purple-50 border border-purple-200 dark:bg-purple-950/40 dark:border-purple-800/50 rounded-lg p-3 text-xs">
          <div className="text-[11px] font-semibold text-purple-700 dark:text-purple-300 mb-1 flex items-center gap-1.5">
            <span>🔗</span> Link hoàn chỉnh sẽ được chèn:
          </div>
          <div className="font-mono text-purple-950 dark:text-purple-100 break-all select-all font-medium leading-relaxed bg-white/70 dark:bg-black/30 p-2 rounded border border-purple-100 dark:border-purple-900/50">
            {finalUrl}
          </div>
        </div>
      )}

      <div className="flex justify-end gap-2 mt-2">
        <Button
          type="button"
          className="!bg-gray-100 hover:!bg-gray-200 text-gray-800 border border-gray-300 dark:!bg-white/10 dark:hover:!bg-white/20 dark:text-white dark:border-white/10 rounded"
          onClick={close}
        >
          Hủy
        </Button>
        <Button onClick={handleConfirm} disabled={!finalUrl}>
          Chèn vào bài viết
        </Button>
      </div>
    </div>
  );
};
