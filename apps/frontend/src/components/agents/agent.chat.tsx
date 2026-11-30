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
  useCopilotChatInternal,
} from '@copilotkit/react-core';
import {
  MediaPortal,
  PropertiesContext,
} from '@gitroom/frontend/components/agents/agent';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { useParams } from 'next/navigation';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { AddEditModal } from '@gitroom/frontend/components/new-launch/add.edit.modal';
import dayjs from 'dayjs';
import {
  fromUtc,
  getTimezone,
  newDayjs,
} from '@gitroom/frontend/components/layout/set.timezone';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';
import { ExistingDataContextProvider } from '@gitroom/frontend/components/launches/helpers/use.existing.data';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { hasExtension } from '@gitroom/helpers/utils/has.extension';
import useSWR from 'swr';
import {
  APPROVAL_MODE_OPTIONS,
  AiConfigData,
  AiConfigSetup,
  AiConfigModal,
} from '@gitroom/frontend/components/agents/ai.config.component';
import {
  BrandMemoryListResponse,
  BrandMemoryModal,
} from '@gitroom/frontend/components/agents/brand-memory.component';
import { AiRoutinesModal } from '@gitroom/frontend/components/agents/ai-routines.component';

export const AgentChat: FC = () => {
  const { backendUrl } = useVariables();
  const params = useParams<{ id: string }>();
  const { properties } = useContext(PropertiesContext);
  const t = useT();
  const fetch = useFetch();

  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showBrandMemoryModal, setShowBrandMemoryModal] = useState(false);
  const [showRoutinesModal, setShowRoutinesModal] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get('tab') === 'routines') {
        setShowRoutinesModal(true);
      }
    }
  }, []);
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

  const [userTimezone, setUserTimezone] = useState<string>(() =>
    typeof window !== 'undefined' ? getTimezone() : 'UTC'
  );

  useEffect(() => {
    const detected = getTimezone();
    if (detected && detected !== userTimezone) {
      setUserTimezone(detected);
    }
  }, []);

  const copilotProperties = useMemo(
    () => ({
      integrations: properties,
      brandProfileId: effectiveBrandId,
      timezone: userTimezone,
    }),
    [properties, effectiveBrandId, userTimezone]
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
          <div className="w-full flex items-center justify-between px-5 py-2.5 border-b border-newTableBorder bg-newBgColorInner z-20 shrink-0 gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>{t('ai_active', 'AI Active')}</span>
              </div>
              <span className="text-xs text-textColor/70 font-mono bg-newBgColor px-2.5 py-0.5 rounded border border-newTableBorder">
                {aiConfig?.model || 'gpt-4.1'}
              </span>
              <span
                title={(() => {
                  const opt = APPROVAL_MODE_OPTIONS.find(
                    (o) => o.id === (aiConfig?.approvalMode || 'ask')
                  );
                  return opt ? t(opt.descKey, opt.desc) : '';
                })()}
                className="text-[11px] font-medium px-2 py-0.5 rounded-full border border-newTableBorder bg-newBgColor text-textColor/80"
              >
                {(() => {
                  const opt = APPROVAL_MODE_OPTIONS.find(
                    (o) => o.id === (aiConfig?.approvalMode || 'ask')
                  );
                  return opt
                    ? t(opt.shortLabelKey, opt.shortLabel)
                    : t('ai_approval_ask_short', 'Ask approval');
                })()}
              </span>
              <WorkflowStageBadge />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 bg-newBgColor border border-newTableBorder rounded-lg px-2.5 py-1 text-xs">
                <span className="text-textColor/60 font-medium">Brand:</span>
                <select
                  value={brandMode}
                  onChange={(e) => setBrandMode(e.target.value)}
                  className="bg-transparent text-textColor font-semibold focus:outline-none cursor-pointer max-w-[180px]"
                  title={t(
                    'select_brand_memory',
                    'Select Brand Memory profile for this conversation'
                  )}
                >
                  <option value="auto" className="bg-newBgColor text-textColor">
                    {autoMatchedBrand
                      ? t('brand_auto_matched', {
                          defaultValue: 'Auto ({{name}}{{suffix}})',
                          name: autoMatchedBrand.brand.name,
                          suffix: autoMatchedBrand.byChannel
                            ? t('brand_auto_by_channel', ' · by channel')
                            : '',
                        })
                      : t('brand_auto_fallback', 'Auto (by channel / default)')}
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
                    {t('brand_none_option', 'Do not use Brand Memory')}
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
              <button
                type="button"
                onClick={() => setShowRoutinesModal(true)}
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
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span>{t('ai_routines', 'AI Routines')}</span>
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
            approvalMode: 'ask',
            isAdmin: true,
          })
        }
      />

      <BrandMemoryModal
        isOpen={showBrandMemoryModal}
        onClose={() => setShowBrandMemoryModal(false)}
        initialBrandId={effectiveBrandId}
      />

      <AiRoutinesModal
        isOpen={showRoutinesModal}
        onClose={() => setShowRoutinesModal(false)}
      />
    </>
  );
};

type LoadedChatMessage = {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
};

const extractMessageText = (rawContent: any): string => {
  if (!rawContent) return '';
  let parsed = rawContent;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return parsed;
    }
  }
  if (typeof parsed === 'string') return parsed;
  if (typeof parsed?.content === 'string' && parsed.content) {
    return parsed.content;
  }
  if (Array.isArray(parsed?.parts)) {
    const text = parsed.parts
      .map((part: any) => (part?.type === 'text' ? part.text || '' : ''))
      .join('');
    if (text) return text;
    for (const part of parsed.parts) {
      const inv = part?.toolInvocation;
      if (
        part?.type === 'tool-invocation' &&
        inv?.toolName === 'approveAction' &&
        inv?.args
      ) {
        const title = inv.args.title ? `**${inv.args.title}**\n` : '';
        const summary = inv.args.summary || '';
        const preview = inv.args.contentPreview
          ? `\n\n${inv.args.contentPreview}`
          : '';
        if (title || summary || preview) {
          return `${title}${summary}${preview}`.trim();
        }
      }
    }
  }
  return '';
};

const LoadMessages: FC<{ id: string }> = ({ id }) => {
  const { messages, setMessages, agent, isAvailable } =
    useCopilotChatInternal();
  const fetch = useFetch();
  const currentId = useRef<string | null>(null);
  const agentRef = useRef(agent);
  agentRef.current = agent;
  const setMessagesRef = useRef(setMessages);
  setMessagesRef.current = setMessages;
  const restoreAttemptsRef = useRef(0);
  const restoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [loadVersion, setLoadVersion] = useState(0);
  // dbMessages: plain serializable DB data only — NEVER overwritten with live CopilotKit messages
  const dbMessages = useRef<LoadedChatMessage[]>([]);
  const loaded = useRef<{
    id: string;
    ready: boolean;
  } | null>(null);

  /** Safely call setMessages, catching DataCloneError from CopilotKit's structuredClone_ */
  const safeSetMessages = useCallback(
    (list: LoadedChatMessage[]) => {
      // Ensure each object is a plain serializable clone — no functions, no class instances
      const safe = list.map((m) => ({
        id: m.id,
        role: m.role as 'user' | 'assistant' | 'system',
        content: typeof m.content === 'string' ? m.content : String(m.content ?? ''),
      }));
      try {
        setMessagesRef.current(safe as any);
      } catch (e) {
        console.warn('[LoadMessages] setMessages failed (DataCloneError?):', e);
      }
    },
    []
  );

  const loadMessages = useCallback(
    async (idToSet: string) => {
      try {
        const res = await fetch(`/copilot/${idToSet}/list`);
        if (!res.ok) return;
        const data = await res.json();
        const rawList = Array.isArray(data?.messages) ? data.messages : [];
        const list = rawList
          .map((p: any): LoadedChatMessage | null => {
            const text = extractMessageText(p?.content);
            if (!text.trim()) return null;
            const role =
              p?.role === 'user' || p?.role === 'assistant' || p?.role === 'system'
                ? p.role
                : null;
            if (!role) return null;
            return {
              id: p.id || makeId(10),
              role,
              content: text,
            };
          })
          .filter(
            (m: LoadedChatMessage | null): m is LoadedChatMessage => m !== null
          );

        if (currentId.current !== idToSet) {
          return;
        }

        // Store plain DB data; do NOT mix with live CopilotKit messages
        dbMessages.current = list;
        loaded.current = { id: idToSet, ready: true };
        restoreAttemptsRef.current = 0;

        // Delay slightly to let connectAgent finish its own setMessages([]) call first,
        // then we overwrite with the restored history.
        if (restoreTimerRef.current) {
          clearTimeout(restoreTimerRef.current);
        }
        restoreTimerRef.current = setTimeout(() => {
          restoreTimerRef.current = null;
          if (currentId.current !== idToSet) return;
          safeSetMessages(list);
          setLoadVersion((v) => v + 1);
        }, 150);
      } catch (err) {
        console.error('[LoadMessages] Failed to load conversation messages:', err);
      }
    },
    [fetch, safeSetMessages]
  );

  useEffect(() => {
    currentId.current = id;
    restoreAttemptsRef.current = 0;
    dbMessages.current = [];
    if (restoreTimerRef.current) {
      clearTimeout(restoreTimerRef.current);
      restoreTimerRef.current = null;
    }
    if (id === 'new') {
      loaded.current = { id, ready: true };
      // Clear any stale messages from previous conversation
      try { setMessagesRef.current([]); } catch (_) { /* ignore */ }
      return () => {
        if (restoreTimerRef.current) {
          clearTimeout(restoreTimerRef.current);
          restoreTimerRef.current = null;
        }
      };
    }
    loaded.current = { id, ready: false };
    try { setMessagesRef.current([]); } catch (_) { /* ignore */ }
    loadMessages(id);
    return () => {
      if (restoreTimerRef.current) {
        clearTimeout(restoreTimerRef.current);
        restoreTimerRef.current = null;
      }
    };
  }, [id, loadMessages]);

  // Guard: if connectAgent resets messages to [] after our restore, re-apply DB messages.
  // We only retry if we have DB data and messages are empty.
  // We do NOT store live CopilotKit messages back into dbMessages (avoids function pollution).
  useEffect(() => {
    if (!loaded.current || loaded.current.id !== id || !loaded.current.ready) {
      return;
    }
    // id === 'new': nothing to restore
    if (id === 'new' || dbMessages.current.length === 0) {
      return;
    }
    // messages already populated — no need to restore
    if (messages.length > 0) {
      return;
    }
    // agent not ready yet
    if (!agent || !isAvailable) {
      return;
    }
    if (restoreAttemptsRef.current >= 3) {
      return;
    }
    restoreAttemptsRef.current += 1;
    safeSetMessages(dbMessages.current);
  }, [messages, id, agent, isAvailable, loadVersion, safeSetMessages]);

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

  useCopilotAction({
    name: 'approveAction',
    description:
      'Render an interactive Approval Card in chat and wait for user approval before executing a mutating action (creating/scheduling/publishing posts, updating settings, deleting posts, or saving Brand Memory).',
    parameters: [
      {
        name: 'actionType',
        type: 'string',
        description:
          'One of: draft_post, schedule_post, publish_now, update_post_settings, delete_post, save_brand_memory',
      },
      {
        name: 'title',
        type: 'string',
        description: 'Short clear title of the proposed action',
      },
      {
        name: 'summary',
        type: 'string',
        description: 'Concise description of what will be executed if approved',
      },
      {
        name: 'channelNames',
        type: 'string[]',
        description: 'Target social channels affected',
        required: false,
      },
      {
        name: 'scheduledTime',
        type: 'string',
        description: 'Human-readable schedule time or date window',
        required: false,
      },
      {
        name: 'scheduledDateUtc',
        type: 'string',
        description:
          'Exact scheduled datetime in UTC ISO-8601 ending in Z returned by resolveScheduleTimeTool (e.g. "2026-11-30T00:15:00.000Z"). REQUIRED when actionType is schedule_post.',
        required: false,
      },
      {
        name: 'dayOffset',
        type: 'number',
        description:
          'Optional relative day offset from today (0 = today, 1 = tomorrow, 2 = day after tomorrow) when user requested a relative date',
        required: false,
      },
      {
        name: 'localTime24h',
        type: 'string',
        description:
          'Optional 24-hour local clock time "HH:mm" (e.g. "07:15", "09:00") requested by user',
        required: false,
      },
      {
        name: 'contentPreview',
        type: 'string',
        description: 'Preview excerpt of post copy, settings diff, or memory note',
        required: false,
      },
      {
        name: 'isDestructive',
        type: 'boolean',
        description: 'True for destructive or immediate publish actions',
        required: false,
      },
    ],
    renderAndWaitForResponse: ({ args, status, respond }) => (
      <ApprovalCard args={args} status={status} respond={respond} />
    ),
  });

  return null;
};

const TOOL_TO_STAGE: Record<string, { label: string; colorClass: string }> = {
  resolveScheduleTimeTool: {
    label: 'Tính lịch đăng',
    colorClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  },
  webBrowseTool: {
    label: 'Nghiên cứu Web',
    colorClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  },
  readBrandMemoryTool: {
    label: 'Đọc Brand Memory',
    colorClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  },
  integrationListTool: {
    label: 'Nghiên cứu Kênh',
    colorClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  },
  groupListTool: {
    label: 'Nghiên cứu Nhóm',
    colorClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  },
  postsListTool: {
    label: 'Kiểm tra Lịch bài',
    colorClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  },
  mediaListTool: {
    label: 'Tìm Media',
    colorClass: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  },
  generateImageTool: {
    label: 'Tạo Ảnh AI',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  generateVideoTool: {
    label: 'Tạo Video AI',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  generateVideoOptionsTool: {
    label: 'Soạn Video',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  videoFunctionTool: {
    label: 'Soạn Video',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  videoStatusTool: {
    label: 'Kiểm tra Video',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  clippingTool: {
    label: 'Cắt Clip',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  clippingStatusTool: {
    label: 'Kiểm tra Clip',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  uploadFromUrlTool: {
    label: 'Tải Media',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  mediaStatusTool: {
    label: 'Kiểm tra Media',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  integrationValidationTool: {
    label: 'Kiểm tra Quy tắc',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  integrationTriggerTool: {
    label: 'Lấy Tùy chọn Kênh',
    colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  },
  approveAction: {
    label: 'Chờ duyệt thao tác',
    colorClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  },
  manualPosting: {
    label: 'Mở Trình soạn thảo',
    colorClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  },
  integrationSchedulePostTool: {
    label: 'Lên lịch / Đăng bài',
    colorClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  },
  postSettingsTool: {
    label: 'Cập nhật Cài đặt Bài',
    colorClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  },
  deletePostTool: {
    label: 'Xóa Bài viết',
    colorClass: 'bg-red-500/10 text-red-400 border-red-500/20',
  },
  saveBrandMemoryTool: {
    label: 'Lưu Brand Memory',
    colorClass: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
  },
};

const resolveStageFromToolName = (name: string) => {
  if (!name) return null;
  if (TOOL_TO_STAGE[name]) return TOOL_TO_STAGE[name];
  if (name.startsWith('integrationSchema')) {
    return {
      label: 'Kiểm tra Schema Kênh',
      colorClass: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
    };
  }
  return null;
};

const WorkflowStageBadge: FC = () => {
  const { isLoading, messages, visibleMessages, interrupt } =
    useCopilotChatInternal();

  const activeStage = useMemo(() => {
    if (interrupt) {
      return TOOL_TO_STAGE.approveAction;
    }
    if (!isLoading) return null;

    const inspectList = [...(messages || []), ...(visibleMessages || [])];
    for (let i = inspectList.length - 1; i >= 0; i--) {
      const msg: any = inspectList[i];
      if (!msg) continue;
      if (Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
        const lastCall = msg.toolCalls[msg.toolCalls.length - 1];
        const toolName = lastCall?.function?.name || lastCall?.name || '';
        const stage = resolveStageFromToolName(toolName);
        if (stage) return stage;
      }
      const msgName = typeof msg.name === 'string' ? msg.name : '';
      if (msgName) {
        const stage = resolveStageFromToolName(msgName);
        if (stage) return stage;
      }
    }

    return {
      label: 'Đang xử lý',
      colorClass: 'bg-[#612BD3]/15 text-[#9B6BFF] border-[#612BD3]/30',
    };
  }, [isLoading, messages, visibleMessages, interrupt]);

  if (!activeStage) return null;

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${activeStage.colorClass}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current animate-ping" />
      <span>{activeStage.label}</span>
    </span>
  );
};

const ACTION_LABELS: Record<string, { label: string; badgeClass: string }> = {
  draft_post: {
    label: 'Lưu Nháp (Draft)',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  },
  schedule_post: {
    label: 'Lên lịch đăng',
    badgeClass: 'bg-[#612BD3]/15 text-[#9B6BFF] border-[#612BD3]/30',
  },
  publish_now: {
    label: 'Đăng bài ngay',
    badgeClass: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  },
  update_post_settings: {
    label: 'Cập nhật cấu hình bài',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/30',
  },
  delete_post: {
    label: 'Xóa bài viết',
    badgeClass: 'bg-red-500/15 text-red-400 border-red-500/30',
  },
  save_brand_memory: {
    label: 'Cập nhật Brand Memory',
    badgeClass: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
  },
};

const ApprovalCard: FC<{
  args: any;
  status: string;
  respond?: (value: any) => void;
}> = ({ args, status, respond }) => {
  const [note, setNote] = useState('');
  const [decision, setDecision] = useState<'approved' | 'rejected' | null>(
    null
  );
  const [localDateTime, setLocalDateTime] = useState('');
  const [userEditedTime, setUserEditedTime] = useState(false);
  const [aiDateWarning, setAiDateWarning] = useState<string | null>(null);

  const tzName = useMemo(() => getTimezone(), []);
  const actionType = String(args?.actionType || 'schedule_post');
  const supportsTimePicker =
    actionType === 'schedule_post' || Boolean(args?.scheduledDateUtc);

  const meta = ACTION_LABELS[actionType] || {
    label: 'Xác nhận thao tác',
    badgeClass: 'bg-[#612BD3]/15 text-[#9B6BFF] border-[#612BD3]/30',
  };
  const isDanger =
    !!args?.isDestructive ||
    actionType === 'delete_post' ||
    actionType === 'publish_now';

  const channels: string[] = Array.isArray(args?.channelNames)
    ? args.channelNames.filter(Boolean).map(String)
    : typeof args?.channelNames === 'string' && args.channelNames.trim()
    ? args.channelNames
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean)
    : [];

  useEffect(() => {
    if (!supportsTimePicker || userEditedTime || decision) return;
    const rawUtc =
      typeof args?.scheduledDateUtc === 'string'
        ? args.scheduledDateUtc.trim()
        : '';

    const isValidUtc =
      rawUtc &&
      /(Z|[+-]\d{2}:?\d{2})$/i.test(rawUtc) &&
      !Number.isNaN(Date.parse(rawUtc));
    const parsedUtcTs = isValidUtc ? Date.parse(rawUtc) : NaN;

    if (
      isValidUtc &&
      !(actionType === 'schedule_post' && parsedUtcTs <= Date.now() + 30_000)
    ) {
      setAiDateWarning(null);
      setLocalDateTime(fromUtc(rawUtc).format('YYYY-MM-DDTHH:mm'));
      return;
    }

    // Deterministic client fallback if AI passed dayOffset + localTime24h cleanly
    const offsetRaw =
      typeof args?.dayOffset === 'number'
        ? args.dayOffset
        : typeof args?.dayOffset === 'string' && args.dayOffset.trim() !== ''
        ? Number(args.dayOffset)
        : NaN;
    const timeMatch =
      typeof args?.localTime24h === 'string'
        ? args.localTime24h.trim().match(/^(\d{1,2}):(\d{2})$/)
        : null;

    if (
      !Number.isNaN(offsetRaw) &&
      offsetRaw >= 0 &&
      offsetRaw <= 365 &&
      timeMatch
    ) {
      const h = Number(timeMatch[1]);
      const m = Number(timeMatch[2]);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        const candidateStr = `${newDayjs()
          .add(Math.floor(offsetRaw), 'day')
          .format('YYYY-MM-DD')}T${String(h).padStart(2, '0')}:${String(
          m
        ).padStart(2, '0')}`;
        const candidateParsed = newDayjs(candidateStr);
        if (
          candidateParsed.isValid() &&
          candidateParsed.toDate().getTime() > Date.now() + 30_000
        ) {
          setAiDateWarning(null);
          setLocalDateTime(candidateStr);
          return;
        }
      }
    }

    if (status === 'executing' && actionType === 'schedule_post') {
      if (isValidUtc && parsedUtcTs <= Date.now() + 30_000) {
        setAiDateWarning(
          `Thời điểm AI đề xuất (${fromUtc(rawUtc).format(
            'DD/MM/YYYY HH:mm'
          )}) nằm trong quá khứ — vui lòng chọn lại thời gian bên dưới.`
        );
      } else {
        setAiDateWarning(
          args?.scheduledTime
            ? `AI chỉ ghi "${String(
                args.scheduledTime
              )}" chưa có mốc ngày giờ chuẩn — hãy chọn chính xác lịch đăng bên dưới.`
            : 'Vui lòng chọn ngày và giờ lên lịch trước khi bấm duyệt.'
        );
      }
      setLocalDateTime('');
    }
  }, [
    supportsTimePicker,
    userEditedTime,
    decision,
    args?.scheduledDateUtc,
    args?.scheduledTime,
    args?.dayOffset,
    args?.localTime24h,
    actionType,
    status,
  ]);

  const pickedSchedule = useMemo(() => {
    if (!supportsTimePicker || !localDateTime) {
      return { valid: false, utcIso: '', localLabel: '', isPast: false };
    }
    const parsed = newDayjs(localDateTime);
    if (!parsed.isValid()) {
      return { valid: false, utcIso: '', localLabel: '', isPast: false };
    }
    const utcDate = parsed.toDate();
    const isPast = utcDate.getTime() <= Date.now() + 30_000;
    return {
      valid: true,
      utcIso: utcDate.toISOString(),
      localLabel: `${parsed.format('DD/MM/YYYY HH:mm')} (${tzName})`,
      isPast,
    };
  }, [supportsTimePicker, localDateTime, tzName]);

  const applyPreset = (
    kind: 'plus1h' | 'tmr0715' | 'tmr0900' | 'tmr2000'
  ) => {
    const nowLocal = newDayjs();
    let nextLocalStr = '';
    if (kind === 'plus1h') {
      nextLocalStr = nowLocal.add(1, 'hour').format('YYYY-MM-DDTHH:mm');
    } else {
      const tmrDate = nowLocal.add(1, 'day').format('YYYY-MM-DD');
      const hm =
        kind === 'tmr0715'
          ? '07:15'
          : kind === 'tmr0900'
          ? '09:00'
          : '20:00';
      nextLocalStr = `${tmrDate}T${hm}`;
    }
    setUserEditedTime(true);
    setAiDateWarning(null);
    setLocalDateTime(nextLocalStr);
  };

  const canApprove = !(
    actionType === 'schedule_post' &&
    (!pickedSchedule.valid || pickedSchedule.isPast)
  );

  const handleApprove = () => {
    if (decision || status !== 'executing' || !respond || !canApprove) return;
    setDecision('approved');
    if (supportsTimePicker && pickedSchedule.valid) {
      respond(
        JSON.stringify({
          approved: true,
          decision: 'approved',
          applyUserScheduleOverride: actionType === 'schedule_post',
          userSelectedScheduleUtc: pickedSchedule.utcIso,
          userSelectedScheduleLocal: pickedSchedule.localLabel,
          instruction: `User approved with confirmed schedule date="${pickedSchedule.utcIso}" (${pickedSchedule.localLabel}). You MUST pass date="${pickedSchedule.utcIso}" verbatim when calling integrationSchedulePostTool with approved=true.`,
        })
      );
      return;
    }

    respond(
      JSON.stringify({
        approved: true,
        decision: 'approved',
        instruction:
          'User approved this action. Now invoke the target backend tool with approved=true.',
      })
    );
  };

  const handleReject = () => {
    if (decision || status !== 'executing' || !respond) return;
    setDecision('rejected');
    respond(
      JSON.stringify({
        approved: false,
        decision: 'rejected',
        reason:
          note.trim() ||
          'Người dùng từ chối thao tác này. Không thực thi lệnh ghi và hãy hỏi hướng điều chỉnh.',
      })
    );
  };

  return (
    <div
      className={`my-2 rounded-xl border p-4 shadow-sm max-w-[560px] ${
        isDanger
          ? 'border-red-500/35 bg-red-500/5'
          : 'border-[#612BD3]/35 bg-newBgColorInner'
      }`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}
        >
          {meta.label}
        </span>
        {decision === 'approved' ? (
          <span className="text-[11px] font-semibold text-emerald-500">
            ✓ Đã duyệt thực thi
          </span>
        ) : decision === 'rejected' ? (
          <span className="text-[11px] font-semibold text-amber-500">
            ✕ Đã từ chối
          </span>
        ) : status === 'complete' ? (
          <span className="text-[11px] text-textColor/60">✓ Đã xử lý</span>
        ) : status === 'inProgress' ? (
          <span className="text-[11px] text-textColor/60 animate-pulse">
            Đang chuẩn bị đề xuất...
          </span>
        ) : (
          <span className="text-[11px] font-medium text-amber-500">
            Chờ bạn xác nhận
          </span>
        )}
      </div>

      {args?.title && (
        <div className="text-sm font-semibold text-textColor mb-1">
          {String(args.title)}
        </div>
      )}

      {args?.summary && (
        <div className="text-xs text-textColor/80 leading-relaxed mb-2">
          {String(args.summary)}
        </div>
      )}

      {(channels.length > 0 || args?.scheduledTime || pickedSchedule.localLabel) && (
        <div className="flex flex-wrap items-center gap-1.5 mb-2.5 text-[11px]">
          {channels.map((ch, idx) => (
            <span
              key={`${ch}-${idx}`}
              className="px-2 py-0.5 rounded bg-newBgColor border border-newTableBorder text-textColor/85 font-medium"
            >
              {ch}
            </span>
          ))}
          {(pickedSchedule.localLabel || args?.scheduledTime) && (
            <span className="px-2 py-0.5 rounded bg-newBgColor border border-newTableBorder text-textColor/75 font-mono">
              🕒 {pickedSchedule.localLabel || String(args.scheduledTime)}
            </span>
          )}
        </div>
      )}

      {supportsTimePicker && status === 'executing' && !decision && (
        <div className="mb-3 rounded-lg border border-newTableBorder bg-newBgColor p-2.5 flex flex-col gap-2">
          {aiDateWarning && (
            <div className="text-[11px] text-amber-500 bg-amber-500/10 border border-amber-500/25 rounded px-2.5 py-1.5 leading-snug">
              ⚠️ {aiDateWarning}
            </div>
          )}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <label className="text-[11px] font-semibold text-textColor/80">
              Chọn / chỉnh lại giờ đăng ({tzName}):
            </label>
            <input
              type="datetime-local"
              value={localDateTime}
              min={newDayjs().format('YYYY-MM-DDTHH:mm')}
              onChange={(e) => {
                setUserEditedTime(true);
                setAiDateWarning(null);
                setLocalDateTime(e.target.value);
              }}
              className="bg-newBgColorInner border border-newTableBorder rounded-md px-2.5 py-1 text-xs text-textColor font-mono focus:outline-none focus:border-[#612BD3]"
            />
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-textColor/55">Chọn nhanh:</span>
            <button
              type="button"
              onClick={() => applyPreset('plus1h')}
              className="text-[10px] px-2 py-0.5 rounded border border-newTableBorder bg-newBgColorInner hover:bg-boxHover text-textColor/80 cursor-pointer"
            >
              +1 giờ
            </button>
            <button
              type="button"
              onClick={() => applyPreset('tmr0715')}
              className="text-[10px] px-2 py-0.5 rounded border border-newTableBorder bg-newBgColorInner hover:bg-boxHover text-textColor/80 cursor-pointer"
            >
              07:15 sáng mai
            </button>
            <button
              type="button"
              onClick={() => applyPreset('tmr0900')}
              className="text-[10px] px-2 py-0.5 rounded border border-newTableBorder bg-newBgColorInner hover:bg-boxHover text-textColor/80 cursor-pointer"
            >
              09:00 sáng mai
            </button>
            <button
              type="button"
              onClick={() => applyPreset('tmr2000')}
              className="text-[10px] px-2 py-0.5 rounded border border-newTableBorder bg-newBgColorInner hover:bg-boxHover text-textColor/80 cursor-pointer"
            >
              20:00 tối mai
            </button>
          </div>
          {pickedSchedule.valid ? (
            pickedSchedule.isPast && actionType === 'schedule_post' ? (
              <div className="text-[11px] text-red-500">
                Thời điểm chọn nằm trong quá khứ — vui lòng chọn giờ ở tương lai.
              </div>
            ) : (
              <div className="text-[10px] text-textColor/60 font-mono">
                Xác nhận UTC: {pickedSchedule.utcIso}
              </div>
            )
          ) : (
            actionType === 'schedule_post' && (
              <div className="text-[11px] text-amber-500">
                Vui lòng chọn ngày &amp; giờ đăng để mở khóa nút Duyệt.
              </div>
            )
          )}
        </div>
      )}

      {args?.contentPreview && (
        <div className="text-xs text-textColor/80 bg-newBgColor border border-newTableBorder rounded-lg p-2.5 mb-3 whitespace-pre-wrap max-h-[160px] overflow-y-auto">
          {String(args.contentPreview)}
        </div>
      )}

      {status === 'executing' && !decision && (
        <div className="flex flex-col gap-2 pt-1 border-t border-newTableBorder/60">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ghi chú nếu cần AI chỉnh sửa lại (tùy chọn)..."
            className="w-full bg-newBgColor border border-newTableBorder rounded-lg px-3 py-1.5 text-xs text-textColor placeholder:text-textColor/40 focus:outline-none focus:border-[#612BD3]"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleReject}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-newTableBorder bg-btnSimple hover:bg-boxHover text-textColor cursor-pointer transition-colors"
            >
              Từ chối
            </button>
            <button
              type="button"
              onClick={handleApprove}
              disabled={!canApprove}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white transition-colors shadow-sm ${
                !canApprove
                  ? 'opacity-45 cursor-not-allowed bg-[#612BD3]'
                  : isDanger
                  ? 'bg-red-600 hover:bg-red-700 cursor-pointer'
                  : 'bg-[#612BD3] hover:bg-[#5520CB] cursor-pointer'
              }`}
            >
              Duyệt &amp; Thực thi
            </button>
          </div>
        </div>
      )}
    </div>
  );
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
