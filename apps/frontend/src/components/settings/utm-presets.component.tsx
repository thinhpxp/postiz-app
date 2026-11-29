'use client';

import React, { FC, useCallback, useMemo } from 'react';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import useSWR from 'swr';
import { Button } from '@gitroom/react/form/button';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { FormProvider, useForm } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { boolean, object, string } from 'yup';
import { Input } from '@gitroom/react/form/input';
import { Select } from '@gitroom/react/form/select';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';

export const UtmPresetsComponent: FC = () => {
  const fetch = useFetch();
  const modal = useModals();
  const toaster = useToaster();
  const t = useT();

  const loadPresets = useCallback(async () => {
    try {
      const res = await (await fetch('/utm-presets')).json();
      return Array.isArray(res) ? res : [];
    } catch {
      return [];
    }
  }, [fetch]);

  const { data: presets = [], mutate: mutatePresets } = useSWR('utm-presets', loadPresets, {
    fallbackData: [],
  });
  const { data: integrations = [] } = useIntegrationList();

  const safeIntegrations = useMemo(() => {
    return Array.isArray(integrations) ? integrations : [];
  }, [integrations]);

  const channelMap = useMemo(() => {
    const map = new Map<string, string>();
    safeIntegrations.forEach((item: any) => {
      map.set(item.id, item.name || item.originalName || item.identifier || item.id);
    });
    return map;
  }, [safeIntegrations]);

  const addOrEditPreset = useCallback(
    (presetData?: any) => () => {
      modal.openModal({
        title: presetData
          ? t('edit_utm_preset', 'Sửa Mẫu UTM')
          : t('add_utm_preset', 'Thêm Mẫu UTM'),
        withCloseButton: true,
        children: (
          <AddOrEditUtmModal
            data={presetData}
            integrations={safeIntegrations}
            reload={mutatePresets}
          />
        ),
      });
    },
    [modal, mutatePresets, safeIntegrations, t]
  );

  const deletePreset = useCallback(
    (preset: any) => async () => {
      if (
        await deleteDialog(
          t(
            'are_you_sure_delete_utm_preset',
            `Bạn có chắc chắn muốn xóa mẫu UTM "${preset.name}"?`
          )
        )
      ) {
        await fetch(`/utm-presets/${preset.id}`, {
          method: 'DELETE',
        });
        mutatePresets();
        toaster.show(t('utm_preset_deleted', 'Đã xóa mẫu UTM thành công'), 'success');
      }
    },
    [fetch, mutatePresets, toaster, t]
  );

  const presetList = Array.isArray(presets) ? presets : [];

  return (
    <div className="flex flex-col">
      <h3 className="text-[20px] font-semibold text-gray-900 dark:text-white">
        {t('utm_presets', 'Quản lý Mẫu UTM (UTM Presets)')}
      </h3>
      <div className="text-gray-600 dark:text-gray-400 mt-[4px] text-sm">
        {t(
          'utm_presets_description',
          'Định cấu hình các bộ tham số UTM theo từng kênh hoặc chiến dịch để người dùng chèn nhanh vào bài viết.'
        )}
      </div>

      <div className="my-[16px] bg-white dark:bg-sixth border border-gray-200 dark:border-fifth rounded-[6px] p-[20px] mobile:p-[12px] flex flex-col gap-[16px] shadow-sm">
        {presetList.length > 0 ? (
          <div className="overflow-x-auto w-full">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-fifth text-gray-500 dark:text-gray-400 text-xs uppercase tracking-wider pb-2">
                  <th className="py-2.5 px-3 font-semibold">Tên mẫu</th>
                  <th className="py-2.5 px-3 font-semibold">Kênh liên kết</th>
                  <th className="py-2.5 px-3 font-semibold">utm_source</th>
                  <th className="py-2.5 px-3 font-semibold">utm_medium</th>
                  <th className="py-2.5 px-3 font-semibold">utm_campaign</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Mặc định</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Hành động</th>
                </tr>
              </thead>
              <tbody>
                {presetList.map((p: any) => (
                  <tr
                    key={p.id}
                    className="border-b border-gray-100 dark:border-fifth/50 hover:bg-gray-50 dark:hover:bg-white/5 transition-colors"
                  >
                    <td className="py-3 px-3 font-medium text-gray-900 dark:text-white">
                      {p.name}
                    </td>
                    <td className="py-3 px-3 text-gray-700 dark:text-gray-300">
                      {p.channelId ? (
                        <span className="font-medium">{channelMap.get(p.channelId) || p.channelId}</span>
                      ) : (
                        <span className="italic text-gray-500 dark:text-gray-400">Áp dụng chung</span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs font-semibold text-purple-700 dark:text-purple-300">
                      {p.utmSource}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs font-semibold text-blue-700 dark:text-blue-300">
                      {p.utmMedium}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-gray-600 dark:text-gray-400">
                      {p.utmCampaignDefault || '-'}
                    </td>
                    <td className="py-3 px-3 text-center">
                      {p.isDefault ? (
                        <span className="bg-green-100 text-green-800 border border-green-300 dark:bg-green-500/20 dark:text-green-400 dark:border-green-500/30 text-xs px-2 py-0.5 rounded font-medium">
                          Có
                        </span>
                      ) : (
                        <span className="text-gray-400 dark:text-gray-500 text-xs">Không</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="flex justify-center gap-2">
                        <Button
                          className="!py-1 !px-2.5 !text-xs !h-[28px] !bg-gray-100 hover:!bg-gray-200 text-gray-800 border border-gray-300 dark:!bg-white/10 dark:hover:!bg-white/20 dark:text-white dark:border-white/10 rounded transition-colors"
                          onClick={addOrEditPreset(p)}
                        >
                          Sửa
                        </Button>
                        <Button
                          className="!py-1 !px-2.5 !text-xs !h-[28px] !bg-red-50 hover:!bg-red-100 text-red-700 border border-red-200 dark:!bg-red-500/20 dark:hover:!bg-red-500/30 dark:text-red-400 dark:border-red-500/30 rounded transition-colors"
                          onClick={deletePreset(p)}
                        >
                          Xóa
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-6 text-gray-500 dark:text-gray-400 italic">
            Chưa có mẫu UTM nào. Bấm nút bên dưới để tạo mẫu đầu tiên.
          </div>
        )}

        <div>
          <Button onClick={addOrEditPreset()} className="mt-2">
            + {t('add_utm_preset', 'Thêm Mẫu UTM Mới')}
          </Button>
        </div>
      </div>
    </div>
  );
};

const utmValidation = object().shape({
  name: string().required('Vui lòng nhập tên mẫu'),
  channelId: string().optional(),
  utmSource: string().required('Vui lòng nhập utm_source'),
  utmMedium: string().required('Vui lòng nhập utm_medium'),
  utmCampaignDefault: string().optional(),
  isDefault: boolean().required(),
});

const AddOrEditUtmModal: FC<{
  data?: any;
  integrations: any[];
  reload: () => void;
}> = ({ data, integrations = [], reload }) => {
  const toast = useToaster();
  const fetch = useFetch();
  const modal = useModals();

  const form = useForm({
    resolver: yupResolver(utmValidation),
    values: {
      name: data?.name || '',
      channelId: data?.channelId || '',
      utmSource: data?.utmSource || '',
      utmMedium: data?.utmMedium || '',
      utmCampaignDefault: data?.utmCampaignDefault || 'daily_share',
      isDefault: data?.isDefault || false,
    },
  });

  const sourceVal = form.watch('utmSource');
  const mediumVal = form.watch('utmMedium');
  const campaignVal = form.watch('utmCampaignDefault');

  const previewQuery = useMemo(() => {
    const parts: string[] = [];
    if (sourceVal) parts.push(`utm_source=${encodeURIComponent(sourceVal)}`);
    if (mediumVal) parts.push(`utm_medium=${encodeURIComponent(mediumVal)}`);
    if (campaignVal) parts.push(`utm_campaign=${encodeURIComponent(campaignVal)}`);
    return parts.length > 0 ? `?${parts.join('&')}` : '';
  }, [sourceVal, mediumVal, campaignVal]);

  const onSubmit = useCallback(
    async (values: any) => {
      await fetch(data?.id ? `/utm-presets/${data.id}` : '/utm-presets', {
        method: data?.id ? 'PUT' : 'POST',
        body: JSON.stringify(values),
      });
      toast.show(
        data?.id ? 'Cập nhật mẫu UTM thành công' : 'Thêm mẫu UTM thành công',
        'success'
      );
      modal.closeCurrent();
      reload();
    },
    [data, fetch, modal, reload, toast]
  );

  const channelOptions = Array.isArray(integrations) ? integrations : [];

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4 pt-2">
        <Input
          label="Tên mẫu gợi nhớ (VD: [Cá nhân] Profile Thịnh PXP)"
          placeholder="Nhập tên mẫu..."
          {...form.register('name')}
        />

        <Select
          label="Kênh mạng xã hội liên kết (Tùy chọn)"
          {...form.register('channelId')}
        >
          <option value="">-- Áp dụng chung cho mọi kênh --</option>
          {channelOptions.map((item: any) => (
            <option key={item.id} value={item.id}>
              {item.name || item.originalName || item.identifier || item.id}
            </option>
          ))}
        </Select>

        <div className="grid grid-cols-2 gap-4">
          <Input
            label="utm_source (Nguồn)"
            placeholder="fb_personal, fb_group, linkedin..."
            {...form.register('utmSource')}
          />
          <Input
            label="utm_medium (Phương thức)"
            placeholder="profile_thinhpxp, tester_vn..."
            {...form.register('utmMedium')}
          />
        </div>

        <Input
          label="utm_campaign mặc định (Chiến dịch)"
          placeholder="daily_share, recruitment, news..."
          {...form.register('utmCampaignDefault')}
        />

        <Select
          label="Đặt làm mẫu mặc định cho toàn hệ thống?"
          {...form.register('isDefault', {
            setValueAs: (v) => v === 'true',
          })}
        >
          <option value="false">Không</option>
          <option value="true">Có (Ưu tiên khi không khớp kênh)</option>
        </Select>

        {previewQuery && (
          <div className="bg-purple-50 border border-purple-200 dark:bg-purple-950/40 dark:border-purple-800/50 rounded-lg p-3 text-xs break-all">
            <div className="text-[11px] font-semibold text-purple-700 dark:text-purple-300 mb-1">
              Xem trước chuỗi UTM sẽ gắn:
            </div>
            <div className="font-mono text-purple-950 dark:text-purple-200 font-medium bg-white/70 dark:bg-black/30 p-2 rounded border border-purple-100 dark:border-purple-900/50">
              {previewQuery}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 mt-2">
          <Button
            type="button"
            className="!bg-gray-100 hover:!bg-gray-200 text-gray-800 border border-gray-300 dark:!bg-white/10 dark:hover:!bg-white/20 dark:text-white dark:border-white/10 rounded"
            onClick={() => modal.closeCurrent()}
          >
            Hủy
          </Button>
          <Button type="submit">Lưu Mẫu UTM</Button>
        </div>
      </form>
    </FormProvider>
  );
};
