'use client';

import React, {
  FC,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CopilotChat,
  CopilotKitCSSProperties,
  InputProps,
  UserMessageProps,
} from '@copilotkit/react-ui';
import { Input } from '@gitroom/frontend/components/agents/agent.input';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import {
  CopilotKit,
  useCopilotAction,
  useCopilotMessagesContext,
} from '@copilotkit/react-core';
import {
  MediaPortal,
  PropertiesContext,
} from '@gitroom/frontend/components/agents/agent';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { useParams } from 'next/navigation';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import {
  Message as CopilotMessage,
  TextMessage,
} from '@copilotkit/runtime-client-gql';
import { AddEditModal } from '@gitroom/frontend/components/new-launch/add.edit.modal';
import dayjs from 'dayjs';
import { fromUtc } from '@gitroom/frontend/components/layout/set.timezone';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';
import { ExistingDataContextProvider } from '@gitroom/frontend/components/launches/helpers/use.existing.data';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { hasExtension } from '@gitroom/helpers/utils/has.extension';
import useSWR from 'swr';
import {
  AiConfigData,
  AiConfigSetup,
  AiConfigModal,
} from '@gitroom/frontend/components/agents/ai.config.component';
import {
  BrandMemoryListResponse,
  BrandMemoryModal,
} from '@gitroom/frontend/components/agents/brand-memory.component';

export const AgentChat: FC = () => {
  const { backendUrl } = useVariables();
  const params = useParams<{ id: string }>();
  const { properties } = useContext(PropertiesContext);
  const t = useT();
  const fetch = useFetch();

  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showBrandMemoryModal, setShowBrandMemoryModal] = useState(false);
  const [brandMode, setBrandMode] = useState<string>('auto');

  const { data: brandData } = useSWR<BrandMemoryListResponse>(
    '/brand-memory',
    async () => {
      const res = await fetch('/brand-memory');
      return res.json();
    }
  );

  const brands = useMemo(() => brandData?.brands || [], [brandData]);

  const autoMatchedBrand = useMemo(() => {
    if (!brands.length) return null;
    const selectedIds = new Set(
      (properties || []).map((p: any) => p?.id).filter(Boolean)
    );
    if (selectedIds.size > 0) {
      let best: typeof brands[number] | null = null;
      let bestCount = 0;
      for (const b of brands) {
        const count = (b.integrationIds || []).filter((id) =>
          selectedIds.has(id)
        ).length;
        if (count > bestCount || (count > 0 && count === bestCount && b.isDefault)) {
          bestCount = count;
          best = b;
        }
      }
      if (best) return { brand: best, byChannel: true };
    }
    const def = brands.find((b) => b.isDefault) || (brands.length === 1 ? brands[0] : null);
    return def ? { brand: def, byChannel: false } : null;
  }, [brands, properties]);

  const effectiveBrandId = useMemo(() => {
    if (brandMode === 'none') return 'none';
    if (brandMode === 'auto') return autoMatchedBrand?.brand?.id || 'auto';
    if (brands.some((b) => b.id === brandMode)) return brandMode;
    return 'auto';
  }, [brandMode, autoMatchedBrand, brands]);

  const copilotProperties = useMemo(
    () => ({
      integrations: properties,
      brandProfileId: effectiveBrandId,
    }),
    [properties, effectiveBrandId]
  );

  const {
    data: aiConfig,
    mutate: mutateAiConfig,
    isLoading,
  } = useSWR<AiConfigData>('/copilot/config', async () => {
    const res = await fetch('/copilot/config');
    return res.json();
  });

  if (isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center h-full">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-[#612BD3] border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-textColor/60">
            {t('loading', 'Loading...')}
          </span>
        </div>
      </div>
    );
  }

  if (!aiConfig?.isConfigured) {
    return (
      <AiConfigSetup
        config={aiConfig}
        onSaveSuccess={(updated) => mutateAiConfig(updated)}
      />
    );
  }

  return (
    <>
      <CopilotKit
        {...(params.id === 'new' ? {} : { threadId: params.id })}
        credentials="include"
        runtimeUrl={backendUrl + '/copilot/agent'}
        useSingleEndpoint={true}
        showDevConsole={false}
        agent="postiz"
        properties={copilotProperties}
      >
        <Hooks />
        <LoadMessages id={params.id} />
        <div
          style={
            {
              '--copilot-kit-primary-color': 'var(--new-btn-text)',
              '--copilot-kit-background-color': 'var(--new-bg-color)',
            } as CopilotKitCSSProperties
          }
          className="trz agent bg-newBgColorInner flex flex-col transition-all flex-1 items-center relative w-full h-full"
        >
          {/* Header Bar with AI Status and Config Button */}
          <div className="w-full flex items-center justify-between px-5 py-2.5 border-b border-newTableBorder bg-newBgColorInner z-20 shrink-0">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>{t('ai_active', 'AI Active')}</span>
              </div>
              <span className="text-xs text-textColor/70 font-mono bg-newBgColor px-2.5 py-0.5 rounded border border-newTableBorder">
                {aiConfig?.model || 'gpt-4.1'}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 bg-newBgColor border border-newTableBorder rounded-lg px-2.5 py-1 text-xs">
                <span className="text-textColor/60 font-medium">Brand:</span>
                <select
                  value={brandMode}
                  onChange={(e) => setBrandMode(e.target.value)}
                  className="bg-transparent text-textColor font-semibold focus:outline-none cursor-pointer max-w-[180px]"
                  title={t('select_brand_memory', 'Chọn Brand Memory áp dụng cho cuộc chat')}
                >
                  <option value="auto" className="bg-newBgColor text-textColor">
                    {autoMatchedBrand
                      ? `Tự động (${autoMatchedBrand.brand.name}${
                          autoMatchedBrand.byChannel ? ' · theo kênh' : ''
                        })`
                      : 'Tự động (theo kênh / mặc định)'}
                  </option>
                  {brands.map((b) => (
                    <option
                      key={b.id}
                      value={b.id}
                      className="bg-newBgColor text-textColor"
                    >
                      {b.name}
                    </option>
                  ))}
                  <option value="none" className="bg-newBgColor text-textColor">
                    Không dùng Brand Memory
                  </option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => setShowBrandMemoryModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-btnSimple hover:bg-boxHover text-textColor border border-newTableBorder transition-all cursor-pointer shadow-sm"
              >
                <svg
                  className="w-3.5 h-3.5 text-[#612BD3]"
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
                <span>{t('brand_memory', 'Brand Memory')}</span>
              </button>
              {aiConfig?.isAdmin && (
                <button
                  type="button"
                  onClick={() => setShowConfigModal(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-btnSimple hover:bg-boxHover text-textColor border border-newTableBorder transition-all cursor-pointer shadow-sm"
                >
                  <svg
                    className="w-3.5 h-3.5 text-[#612BD3]"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                  </svg>
                  <span>{t('ai_settings', 'Cấu hình AI')}</span>
                </button>
              )}
            </div>
          </div>

          {/* CopilotChat */}
          <div className="absolute left-0 top-[48px] w-full h-[calc(100%-48px)] pb-[20px]">
            <CopilotChat
              className="w-full h-full"
              labels={{
                title: t('your_assistant', 'Your Assistant'),
                initial: t(
                  'agent_welcome_message',
                  `Hello, I am your Postiz agent 🙌🏻.
              
I can schedule a post or multiple posts to multiple channels and generate pictures and videos.

You can select the channels you want to use from the left menu.

You can see your previous conversations from the right menu.

You can also use me as an MCP Server, check Settings >> Agents / Dev
`
                ),
              }}
              UserMessage={Message}
              Input={NewInput}
            />
          </div>
        </div>
      </CopilotKit>

      <AiConfigModal
        isOpen={showConfigModal}
        onClose={() => setShowConfigModal(false)}
        config={aiConfig}
        onSaveSuccess={(updated) => mutateAiConfig(updated)}
        onDeleteSuccess={() =>
          mutateAiConfig({
            isConfigured: false,
            maskedKey: '',
            model: 'gpt-4.1',
            baseUrl: '',
            isAdmin: true,
          })
        }
      />

      <BrandMemoryModal
        isOpen={showBrandMemoryModal}
        onClose={() => setShowBrandMemoryModal(false)}
        initialBrandId={effectiveBrandId}
      />
    </>
  );
};

const LoadMessages: FC<{ id: string }> = ({ id }) => {
  const { messages, setMessages } = useCopilotMessagesContext();
  const fetch = useFetch();
  const currentId = useRef<string | null>(null);
  const loaded = useRef<{ id: string; messages: CopilotMessage[] } | null>(
    null
  );

  const loadMessages = useCallback(async (idToSet: string) => {
    const data = await (await fetch(`/copilot/${idToSet}/list`)).json();
    const list = data.messages.map((p: any) => {
      return new TextMessage({
        content:
          p.content.content ||
          (p.content.parts || [])
            .map((part: any) => (part.type === 'text' ? part.text : ''))
            .join(''),
        role: p.role,
      });
    });

    if (currentId.current !== idToSet) {
      return;
    }

    loaded.current = { id: idToSet, messages: list };
    setMessages(list);
  }, []);

  useEffect(() => {
    currentId.current = id;
    if (id === 'new') {
      loaded.current = { id, messages: [] };
      setMessages([]);
      return;
    }
    loaded.current = null;
    loadMessages(id);
  }, [id]);

  // CopilotKit resolves loadAgentState to an empty list for Mastra local agents
  // and can clobber the messages we hold, depending on which request resolves last
  useEffect(() => {
    if (loaded.current?.id !== id) {
      return;
    }

    if (messages.length) {
      loaded.current.messages = messages;
      return;
    }

    if (loaded.current.messages.length) {
      setMessages(loaded.current.messages);
    }
  }, [messages, id]);

  return null;
};

const Message: FC<UserMessageProps> = (props) => {
  const convertContentToImagesAndVideo = useMemo(() => {
    const content = props.message?.content || '';
    const text =
      typeof content === 'string'
        ? content
        : content.map((p) => (p.type === 'text' ? p.text : '')).join('');

    return text
      .replace(/Video: (http.*mp4\n)/g, (match, p1) => {
        return `<video controls class="h-[150px] w-[150px] rounded-[8px] mb-[10px]"><source src="${p1.trim()}" type="video/mp4">Your browser does not support the video tag.</video>`;
      })
      .replace(/Image: (http.*\n)/g, (match, p1) => {
        return `<img src="${p1.trim()}" class="h-[150px] w-[150px] max-w-full border border-newBgColorInner" />`;
      })
      .replace(/\[\-\-Media\-\-\](.*)\[\-\-Media\-\-\]/g, (match, p1) => {
        return `<div class="flex justify-center mt-[20px]">${p1}</div>`;
      })
      .replace(
        /(\[--integrations--\][\s\S]*?\[--integrations--\])/g,
        (match, p1) => {
          return ``;
        }
      );
  }, [props.message?.content]);
  return (
    <div
      className="copilotKitMessage copilotKitUserMessage min-w-[300px]"
      dangerouslySetInnerHTML={{ __html: convertContentToImagesAndVideo }}
    />
  );
};
const NewInput: FC<InputProps> = (props) => {
  const [media, setMedia] = useState([] as { path: string; id: string }[]);
  const [value, setValue] = useState('');
  const { properties } = useContext(PropertiesContext);
  return (
    <>
      <MediaPortal
        value={value}
        media={media}
        setMedia={(e) => setMedia(e.target.value)}
      />
      <Input
        {...props}
        onChange={setValue}
        onSend={(text) => {
          const send = props.onSend(
            text +
              (media.length > 0
                ? '\n[--Media--]' +
                  media
                    .map((m) =>
                      hasExtension(m.path, 'mp4')
                        ? `Video: ${m.path}`
                        : `Image: ${m.path}`
                    )
                    .join('\n') +
                  '\n[--Media--]'
                : '') +
              `
${
  properties.length
    ? `[--integrations--]
Use the following social media platforms: ${JSON.stringify(
        properties.map((p) => ({
          id: p.id,
          platform: p.identifier,
          profilePicture: p.picture,
          additionalSettings: p.additionalSettings,
        }))
      )}
[--integrations--]`
    : ``
}`
          );
          setValue('');
          setMedia([]);
          return send;
        }}
      />
    </>
  );
};

export const Hooks: FC = () => {
  const modals = useModals();

  useCopilotAction({
    name: 'manualPosting',
    description:
      'This tool should be triggered when the user wants to manually add the generated post',
    parameters: [
      {
        name: 'list',
        type: 'object[]',
        description:
          'list of posts to schedule to different social media (integration ids)',
        attributes: [
          {
            name: 'integrationId',
            type: 'string',
            description: 'The integration id',
          },
          {
            name: 'date',
            type: 'string',
            description: 'UTC date of the scheduled post',
          },
          {
            name: 'settings',
            type: 'object',
            description: 'Settings for the integration [input:settings]',
          },
          {
            name: 'posts',
            type: 'object[]',
            description: 'list of posts / comments (one under another)',
            attributes: [
              {
                name: 'content',
                type: 'string',
                description: 'the content of the post',
              },
              {
                name: 'attachments',
                type: 'object[]',
                description: 'list of attachments',
                attributes: [
                  {
                    name: 'id',
                    type: 'string',
                    description: 'id of the attachment',
                  },
                  {
                    name: 'path',
                    type: 'string',
                    description: 'url of the attachment',
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    renderAndWaitForResponse: ({ args, status, respond }) => {
      if (status === 'executing') {
        return <OpenModal args={args} respond={respond} />;
      }

      return null;
    },
  });
  return null;
};

const OpenModal: FC<{
  respond: (value: any) => void;
  args: {
    list: {
      integrationId: string;
      date: string;
      settings?: Record<string, any>;
      posts: { content: string; attachments: { id: string; path: string }[] }[];
    }[];
  };
}> = ({ args, respond }) => {
  const modals = useModals();
  const { properties } = useContext(PropertiesContext);
  const startModal = useCallback(async () => {
    for (const integration of args.list) {
      await new Promise((res) => {
        const group = makeId(10);
        modals.openModal({
          id: 'add-edit-modal',
          closeOnClickOutside: false,
          removeLayout: true,
          closeOnEscape: false,
          withCloseButton: false,
          askClose: true,
          size: '80%',
          title: ``,
          classNames: {
            modal: 'w-[100%] max-w-[1400px] text-textColor',
          },
          children: (
            <ExistingDataContextProvider
              value={{
                group,
                integration: integration.integrationId,
                integrationPicture:
                  properties.find((p) => p.id === integration.integrationId)
                    ?.picture || '',
                settings: integration.settings || {},
                posts: integration.posts.map((p) => ({
                  approvedSubmitForOrder: 'NO',
                  content: p.content,
                  createdAt: new Date().toISOString(),
                  state: 'DRAFT',
                  id: makeId(10),
                  settings: JSON.stringify(integration.settings || {}),
                  group,
                  integrationId: integration.integrationId,
                  integration: properties.find(
                    (p) => p.id === integration.integrationId
                  ),
                  publishDate: dayjs.utc(integration.date).toISOString(),
                  image: p.attachments.map((a) => ({
                    id: a.id,
                    path: a.path,
                  })),
                })),
              }}
            >
              <AddEditModal
                date={fromUtc(integration.date)}
                allIntegrations={properties}
                integrations={properties.filter(
                  (p) => p.id === integration.integrationId
                )}
                onlyValues={integration.posts.map((p) => ({
                  content: p.content,
                  id: makeId(10),
                  settings: integration.settings || {},
                  image: p.attachments.map((a) => ({
                    id: a.id,
                    path: a.path,
                  })),
                }))}
                reopenModal={() => {}}
                mutate={() => res(true)}
              />
            </ExistingDataContextProvider>
          ),
        });
      });
    }

    respond('User scheduled all the posts');
  }, [args, respond, properties]);

  useEffect(() => {
    startModal();
  }, []);
  return (
    <div onClick={() => respond('continue')}>
      Opening manually ${JSON.stringify(args)}
    </div>
  );
};
