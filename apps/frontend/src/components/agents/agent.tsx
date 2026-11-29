'use client';

import React, {
  createContext,
  FC,
  useCallback,
  useMemo,
  useState,
  ReactNode,
} from 'react';
import clsx from 'clsx';
import useCookie from 'react-use-cookie';
import useSWR from 'swr';
import { orderBy } from 'lodash';
import { SVGLine } from '@gitroom/frontend/components/launches/launches.component';
import ImageWithFallback from '@gitroom/react/helpers/image.with.fallback';
import SafeImage from '@gitroom/react/helpers/safe.image';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useWaitForClass } from '@gitroom/helpers/utils/use.wait.for.class';
import { MultiMediaComponent } from '@gitroom/frontend/components/media/media.component';
import { Integration } from '@prisma/client';
import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useDecisionModal } from '@gitroom/frontend/components/layout/new-modal';
import { useClickOutside } from '@mantine/hooks';

export const MediaPortal: FC<{
  media: { path: string; id: string }[];
  value: string;
  setMedia: (event: {
    target: {
      name: string;
      value?: {
        id: string;
        path: string;
        alt?: string;
        thumbnail?: string;
        thumbnailTimestamp?: number;
      }[];
    };
  }) => void;
}> = ({ media, setMedia, value }) => {
  const waitForClass = useWaitForClass('copilotKitMessages');
  const t = useT();
  if (!waitForClass) return null;
  return (
    <div className="pl-[14px] pr-[24px] whitespace-nowrap editor rm-bg">
      <MultiMediaComponent
        allData={[{ content: value }]}
        text={value}
        label={t('attachments', 'Attachments')}
        description=""
        value={media}
        dummy={false}
        name="image"
        onChange={setMedia}
        onOpen={() => {}}
        onClose={() => {}}
      />
    </div>
  );
};

export const AgentList: FC<{ onChange: (arr: any[]) => void }> = ({
  onChange,
}) => {
  const fetch = useFetch();
  const t = useT();
  const [selected, setSelected] = useState([]);

  const load = useCallback(async () => {
    return (await (await fetch('/integrations/list')).json()).integrations;
  }, []);

  const [collapseMenu, setCollapseMenu] = useCookie('collapseMenu', '0');

  const { data } = useSWR('integrations', load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    revalidateOnMount: true,
    refreshWhenHidden: false,
    refreshWhenOffline: false,
    fallbackData: [],
  });

  const setIntegration = useCallback(
    (integration: Integration) => () => {
      if (selected.some((p) => p.id === integration.id)) {
        onChange(selected.filter((p) => p.id !== integration.id));
        setSelected(selected.filter((p) => p.id !== integration.id));
      } else {
        onChange([...selected, integration]);
        setSelected([...selected, integration]);
      }
    },
    [selected]
  );

  const sortedIntegrations = useMemo(() => {
    return orderBy(
      data || [],
      ['type', 'disabled', 'identifier'],
      ['desc', 'asc', 'asc']
    );
  }, [data]);

  return (
    <div
      className={clsx(
        'trz bg-newBgColorInner flex flex-col gap-[15px] transition-all relative mobile:w-full mobile:order-1',
        collapseMenu === '1' ? 'group sidebar w-[100px]' : 'w-[260px]'
      )}
    >
      <div className="absolute top-0 start-0 w-full h-full p-[20px] mobile:p-[12px] mobile:static mobile:h-auto overflow-auto scrollbar scrollbar-thumb-fifth scrollbar-track-newBgColor">
        <div className="flex items-center mobile:hidden">
          <h2 className="group-[.sidebar]:hidden flex-1 text-[20px] font-[500] mb-[15px]">
            {t('select_channels', 'Select Channels')}
          </h2>
          <div
            onClick={() => setCollapseMenu(collapseMenu === '1' ? '0' : '1')}
            className="-mt-3 group-[.sidebar]:rotate-[180deg] group-[.sidebar]:mx-auto text-btnText bg-btnSimple rounded-[6px] w-[24px] h-[24px] flex items-center justify-center cursor-pointer select-none"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="7"
              height="13"
              viewBox="0 0 7 13"
              fill="none"
            >
              <path
                d="M6 11.5L1 6.5L6 1.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
        <div
          className={clsx(
            'flex flex-col gap-[15px] mobile:flex-row mobile:gap-[12px] mobile:ps-[12px] mobile:pt-[6px]'
          )}
        >
          {sortedIntegrations.map((integration, index) => (
            <div
              onClick={setIntegration(integration)}
              key={integration.id}
              className={clsx(
                'flex gap-[12px] items-center group/profile justify-center hover:bg-boxHover rounded-e-[8px] hover:opacity-100 cursor-pointer mobile:shrink-0',
                !selected.some((p) => p.id === integration.id) && 'opacity-20'
              )}
            >
              <div
                className={clsx(
                  'relative rounded-full flex justify-center items-center gap-[6px]',
                  integration.disabled && 'opacity-50'
                )}
              >
                {(integration.inBetweenSteps || integration.refreshNeeded) && (
                  <div className="absolute start-0 top-0 w-[39px] h-[46px] cursor-pointer">
                    <div className="bg-red-500 w-[15px] h-[15px] rounded-full start-0 -top-[5px] absolute z-[200] text-[10px] flex justify-center items-center">
                      !
                    </div>
                    <div className="bg-primary/60 w-[39px] h-[46px] start-0 top-0 absolute rounded-full z-[199]" />
                  </div>
                )}
                <div className="h-full w-[4px] -ms-[12px] rounded-s-[3px] opacity-0 group-hover/profile:opacity-100 transition-opacity">
                  <SVGLine />
                </div>
                <ImageWithFallback
                  fallbackSrc={`/icons/platforms/${integration.identifier}.png`}
                  src={integration.picture}
                  className="rounded-[8px]"
                  alt={integration.identifier}
                  width={36}
                  height={36}
                />
                <SafeImage
                  src={`/icons/platforms/${integration.identifier}.png`}
                  className="rounded-[8px] absolute z-10 bottom-[5px] -end-[5px] border border-fifth"
                  alt={integration.identifier}
                  width={18.41}
                  height={18.41}
                />
              </div>
              <div
                className={clsx(
                  'flex-1 whitespace-nowrap text-ellipsis overflow-hidden group-[.sidebar]:hidden mobile:hidden',
                  integration.disabled && 'opacity-50'
                )}
              >
                {integration.name}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const PropertiesContext = createContext({ properties: [] });
export const Agent: FC<{ children: ReactNode }> = ({ children }) => {
  const [properties, setProperties] = useState([]);

  return (
    <PropertiesContext.Provider value={{ properties }}>
      <AgentList onChange={setProperties} />
      <div className="bg-newBgColorInner flex flex-1 mobile:order-3 mobile:min-h-[500px]">
        {children}
      </div>
      <Threads />
    </PropertiesContext.Provider>
  );
};

const Threads: FC = () => {
  const fetch = useFetch();
  const router = useRouter();
  const pathname = usePathname();
  const t = useT();
  const decision = useDecisionModal();
  const { id } = useParams<{ id: string }>();

  const threads = useCallback(async () => {
    return (await fetch('/copilot/list')).json();
  }, [fetch]);

  const { data, mutate } = useSWR('threads', threads, {
    revalidateOnFocus: true,
  });

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const menuRef = useClickOutside<HTMLDivElement>(() => {
    setOpenMenuId(null);
  });

  const handleStartRename = useCallback(
    (threadId: string, currentTitle: string, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setOpenMenuId(null);
      setEditingId(threadId);
      setEditTitle(currentTitle || '');
    },
    []
  );

  const handleSaveRename = useCallback(
    async (threadId: string) => {
      const trimmed = editTitle.trim();
      if (!trimmed || isSubmitting) return;
      setIsSubmitting(true);
      try {
        const res = await fetch(`/copilot/${threadId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: trimmed }),
        });
        if (res.ok) {
          await mutate();
          setEditingId(null);
        }
      } catch (err) {
        console.error('Failed to update title:', err);
      } finally {
        setIsSubmitting(false);
      }
    },
    [editTitle, fetch, isSubmitting, mutate]
  );

  const handleDelete = useCallback(
    async (threadId: string, title: string, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setOpenMenuId(null);

      const ok = await decision.open({
        title: t('delete_conversation', 'Xóa cuộc hội thoại'),
        description: t(
          'delete_conversation_confirm',
          `Bạn có chắc chắn muốn xóa "${title || 'cuộc hội thoại này'}" không? Toàn bộ tin nhắn trong cuộc hội thoại sẽ bị xóa vĩnh viễn.`
        ),
        approveLabel: t('delete', 'Xóa'),
        cancelLabel: t('cancel', 'Hủy'),
        destructive: true,
      });

      if (!ok) return;

      try {
        const res = await fetch(`/copilot/${threadId}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          await mutate();
          if (id === threadId) {
            router.push('/agents');
          }
        }
      } catch (err) {
        console.error('Failed to delete thread:', err);
      }
    },
    [decision, fetch, id, mutate, router, t]
  );

  return (
    <div
      className={clsx(
        'trz bg-newBgColorInner flex flex-col gap-[15px] transition-all relative',
        'w-[260px] mobile:w-full mobile:order-2'
      )}
    >
      <div className="absolute top-0 start-0 w-full h-full p-[20px] mobile:p-[12px] mobile:static mobile:h-auto mobile:flex mobile:gap-[8px] mobile:items-center overflow-auto scrollbar scrollbar-thumb-fifth scrollbar-track-newBgColor">
        <div className="mb-[15px] mobile:mb-0 justify-center flex group-[.sidebar]:pb-[15px] mobile:shrink-0">
          <Link
            href={`/agents`}
            className="text-white whitespace-nowrap flex-1 pt-[12px] pb-[14px] ps-[16px] pe-[20px] group-[.sidebar]:p-0 min-h-[44px] max-h-[44px] rounded-md bg-btnPrimary flex justify-center items-center gap-[5px] outline-none hover:opacity-90 transition-opacity"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="21"
              height="20"
              viewBox="0 0 21 20"
              fill="none"
              className="min-w-[21px] min-h-[20px]"
            >
              <path
                d="M10.5001 4.16699V15.8337M4.66675 10.0003H16.3334"
                stroke="white"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div className="flex-1 text-start text-[16px] group-[.sidebar]:hidden">
              {t('start_a_new_chat', 'Start a new chat')}
            </div>
          </Link>
        </div>

        <div className="flex flex-col gap-[2px] mobile:flex-row mobile:gap-[4px]">
          {data?.threads?.map((p: any) => (
            <div
              key={p.id}
              className={clsx(
                'group/item relative flex items-center justify-between rounded-[10px] hover:bg-newBgColor transition-all mobile:shrink-0 mobile:max-w-[200px] mobile:border mobile:border-newTableBorder',
                p.id === id ? 'bg-newBgColor' : ''
              )}
            >
              {editingId === p.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveRename(p.id);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1 w-full px-2 py-1.5"
                >
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    autoFocus
                    disabled={isSubmitting}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    className="flex-1 bg-newBgColorInner text-textColor text-xs px-2 py-1 rounded border border-primary outline-none min-w-0"
                    placeholder={t('enter_title', 'Nhập tên cuộc hội thoại...')}
                  />
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="p-1 hover:text-emerald-500 text-textColor/70 transition-colors shrink-0 cursor-pointer"
                    title={t('save', 'Lưu')}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="p-1 hover:text-red-500 text-textColor/70 transition-colors shrink-0 cursor-pointer"
                    title={t('cancel', 'Hủy')}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </form>
              ) : (
                <>
                  <Link
                    className={clsx(
                      'flex-1 min-w-0 px-[10px] py-[8px] overflow-ellipsis overflow-hidden whitespace-nowrap text-sm cursor-pointer outline-none',
                      p.id === id
                        ? 'text-textColor font-medium'
                        : 'text-textColor/80 hover:text-textColor'
                    )}
                    href={`/agents/${p.id}`}
                    title={p.title}
                  >
                    {p.title || t('untitled_conversation', 'Cuộc trò chuyện mới')}
                  </Link>

                  <div
                    className="relative pe-1 shrink-0"
                    ref={openMenuId === p.id ? menuRef : null}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setOpenMenuId(openMenuId === p.id ? null : p.id);
                      }}
                      className={clsx(
                        'p-1.5 rounded-md hover:bg-boxHover text-textColor/50 hover:text-textColor transition-all cursor-pointer',
                        openMenuId === p.id
                          ? 'opacity-100 bg-boxHover text-textColor'
                          : 'opacity-0 group-hover/item:opacity-100 mobile:opacity-100'
                      )}
                      title={t('options', 'Tùy chọn')}
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <circle cx="12" cy="12" r="2" />
                        <circle cx="19" cy="12" r="2" />
                        <circle cx="5" cy="12" r="2" />
                      </svg>
                    </button>

                    {openMenuId === p.id && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute right-0 top-full mt-1 w-[150px] bg-newBgColor border border-newTableBorder rounded-lg shadow-xl z-50 py-1 backdrop-blur-md animate-fadeIn"
                      >
                        <button
                          type="button"
                          onClick={(e) => handleStartRename(p.id, p.title, e)}
                          className="w-full text-start px-3 py-1.5 text-xs text-textColor hover:bg-boxHover flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="13"
                            height="13"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                          <span>{t('rename', 'Đổi tên')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleDelete(p.id, p.title, e)}
                          className="w-full text-start px-3 py-1.5 text-xs text-red-500 hover:bg-red-500/10 flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="13"
                            height="13"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="3 6 5 6 21 6" />
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                          </svg>
                          <span>{t('delete', 'Xóa')}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          ))}

          {(!data?.threads || data.threads.length === 0) && (
            <div className="text-center py-6 px-2 text-xs text-textColor/40">
              {t('no_conversations_yet', 'Chưa có cuộc hội thoại nào')}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
