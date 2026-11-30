'use client';

import React, { FC, useState, useCallback, useMemo, useEffect } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';

export type AiApprovalMode = 'ask' | 'auto_draft' | 'full';

export const APPROVAL_MODE_OPTIONS: {
  id: AiApprovalMode;
  labelKey: string;
  shortLabelKey: string;
  descKey: string;
  label: string;
  shortLabel: string;
  desc: string;
}[] = [
  {
    id: 'ask',
    labelKey: 'ai_approval_ask_label',
    shortLabelKey: 'ai_approval_ask_short',
    descKey: 'ai_approval_ask_desc',
    label: 'Ask Confirmation (Safe)',
    shortLabel: 'Ask approval',
    desc: 'Always show an Approval Card before creating, scheduling, deleting posts, or writing Brand Memory.',
  },
  {
    id: 'auto_draft',
    labelKey: 'ai_approval_auto_draft_label',
    shortLabelKey: 'ai_approval_auto_draft_short',
    descKey: 'ai_approval_auto_draft_desc',
    label: 'Auto Draft, Ask on Schedule/Delete',
    shortLabel: 'Auto Draft',
    desc: 'AI automatically saves drafts and Brand Memory, but still asks approval before scheduling, publishing now, or deleting.',
  },
  {
    id: 'full',
    labelKey: 'ai_approval_full_label',
    shortLabelKey: 'ai_approval_full_short',
    descKey: 'ai_approval_full_desc',
    label: 'Full Autonomous',
    shortLabel: 'Autonomous',
    desc: 'AI executes requested actions immediately without pausing for manual card approval.',
  },
];

export const ApprovalModeSelector: FC<{
  value: AiApprovalMode;
  onChange: (mode: AiApprovalMode) => void;
  compact?: boolean;
}> = ({ value, onChange, compact }) => {
  const t = useT();
  return (
    <div className="flex flex-col gap-[6px]">
      <label
        className={clsx(
          'font-[600] uppercase tracking-wider',
          compact
            ? 'text-xs text-textColor/70'
            : 'text-[12px] text-customColor18'
        )}
      >
        {t('ai_approval_mode_label', 'Action Approval Mode')}
      </label>
      <div
        className={clsx(
          'grid gap-[8px]',
          compact ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-3'
        )}
      >
        {APPROVAL_MODE_OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              className={clsx(
                'text-left rounded-[8px] border transition-all cursor-pointer flex flex-col gap-[3px]',
                compact ? 'px-3 py-2' : 'p-[11px]',
                active
                  ? 'border-[#612BD3] bg-[#612BD3]/10 text-textColor'
                  : 'border-newBorder bg-newBgColorInner text-customColor18 hover:text-textColor hover:bg-boxHover'
              )}
            >
              <div className="flex items-center justify-between gap-[6px]">
                <span className="text-[12px] font-[600] text-textColor">
                  {t(opt.labelKey, opt.label)}
                </span>
                <span
                  className={clsx(
                    'w-[8px] h-[8px] rounded-full shrink-0',
                    active ? 'bg-[#612BD3]' : 'bg-newBorder'
                  )}
                />
              </div>
              <span className="text-[11px] leading-[1.35] opacity-85">
                {t(opt.descKey, opt.desc)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface AiConfigData {
  isConfigured: boolean;
  maskedKey: string;
  model: string;
  baseUrl: string;
  authStrategy?: string;
  approvalMode?: AiApprovalMode;
  isAdmin: boolean;
}

export type PresetCategory = 'cloud' | 'fast' | 'router' | 'local';

export interface Preset {
  id: string;
  name: string;
  nameKey?: string;
  category: PresetCategory;
  model: string;
  baseUrl: string;
  authStrategy: 'bearer_token' | 'api_key_header' | 'no_auth';
  placeholderKey: string;
  placeholderKeyI18n?: string;
  docUrl: string;
  description: string;
  quickModels?: string[];
}

export const PRESET_CATEGORIES: { id: PresetCategory; label: string; icon: string }[] = [
  { id: 'cloud', label: 'Cloud Frontier', icon: '☁️' },
  { id: 'fast', label: 'High-Speed', icon: '⚡' },
  { id: 'router', label: 'Routers & Cloud', icon: '🔀' },
  { id: 'local', label: 'Local / Self-Hosted', icon: '🏠' },
];

export const PRESETS: Preset[] = [
  // 1. Cloud Frontier
  {
    id: 'openai',
    name: 'OpenAI',
    category: 'cloud',
    model: 'gpt-4.1',
    baseUrl: '',
    authStrategy: 'bearer_token',
    placeholderKey: 'sk-proj-...',
    docUrl: 'https://platform.openai.com/api-keys',
    description: 'GPT-4o, GPT-4.1, o3, o1 official frontier models',
    quickModels: ['gpt-4.1', 'gpt-4o', 'gpt-4o-mini', 'o3-mini'],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    category: 'cloud',
    model: 'gemini-3.1-flash-lite',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    authStrategy: 'bearer_token',
    placeholderKey: 'AIzaSy...',
    docUrl: 'https://aistudio.google.com/app/apikey',
    description: 'Gemini 3.1 Flash-Lite / 2.5 Flash via OpenAI-compatible endpoint',
    quickModels: ['gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-2.0-flash'],
  },
  {
    id: 'mistral',
    name: 'Mistral AI',
    category: 'cloud',
    model: 'mistral-large-latest',
    baseUrl: 'https://api.mistral.ai/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'mis_...',
    docUrl: 'https://console.mistral.ai/api-keys',
    description: 'Mistral Large, Pixtral, Codestral models',
    quickModels: ['mistral-large-latest', 'mistral-small-latest', 'codestral-latest'],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    category: 'cloud',
    model: 'deepseek-chat',
    baseUrl: 'https://api.deepseek.com/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'sk-...',
    docUrl: 'https://platform.deepseek.com/api_keys',
    description: 'DeepSeek V3 & R1 reasoning models at ultra-low cost',
    quickModels: ['deepseek-chat', 'deepseek-reasoner'],
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    category: 'cloud',
    model: 'grok-3-mini',
    baseUrl: 'https://api.x.ai/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'xai-...',
    docUrl: 'https://console.x.ai/',
    description: 'Grok-3 & Grok-2 models from xAI',
    quickModels: ['grok-3-mini', 'grok-2', 'grok-2-mini'],
  },
  {
    id: 'cohere',
    name: 'Cohere',
    category: 'cloud',
    model: 'command-r-plus',
    baseUrl: 'https://api.cohere.com/compatibility/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'coh-...',
    docUrl: 'https://dashboard.cohere.com/api-keys',
    description: 'Command R+ models via OpenAI compatibility endpoint',
    quickModels: ['command-r-plus', 'command-r', 'command-light'],
  },

  // 2. High-Speed Inference
  {
    id: 'groq',
    name: 'Groq',
    category: 'fast',
    model: 'llama-3.3-70b-versatile',
    baseUrl: 'https://api.groq.com/openai/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'gsk_...',
    docUrl: 'https://console.groq.com/keys',
    description: 'Ultra-fast inference on dedicated LPU hardware',
    quickModels: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'],
  },
  {
    id: 'together',
    name: 'Together AI',
    category: 'fast',
    model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    baseUrl: 'https://api.together.xyz/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'together-...',
    docUrl: 'https://api.together.ai/settings/api-keys',
    description: '200+ open-weight models with high throughput',
    quickModels: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'meta-llama/Meta-Llama-3.1-8B-Instruct-Turbo'],
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    category: 'fast',
    model: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'fw_...',
    docUrl: 'https://fireworks.ai/api-keys',
    description: 'High-speed inference optimized for production apps',
    quickModels: ['accounts/fireworks/models/llama-v3p3-70b-instruct', 'accounts/fireworks/models/llama-v3p1-8b-instruct'],
  },
  {
    id: 'deepinfra',
    name: 'DeepInfra',
    category: 'fast',
    model: 'meta-llama/Llama-3.3-70B-Instruct',
    baseUrl: 'https://api.deepinfra.com/v1/openai',
    authStrategy: 'bearer_token',
    placeholderKey: 'di_...',
    docUrl: 'https://deepinfra.com/dash/api_keys',
    description: 'Low-cost serverless inference for open models',
    quickModels: ['meta-llama/Llama-3.3-70B-Instruct', 'meta-llama/Meta-Llama-3.1-8B-Instruct'],
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    category: 'fast',
    model: 'llama3.1-70b',
    baseUrl: 'https://api.cerebras.ai/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'csk-...',
    docUrl: 'https://cloud.cerebras.ai/',
    description: 'Ultra-fast Wafer-Scale Engine inference',
    quickModels: ['llama3.1-70b', 'llama3.1-8b'],
  },
  {
    id: 'hyperbolic',
    name: 'Hyperbolic',
    category: 'fast',
    model: 'meta-llama/Llama-3.3-70B-Instruct',
    baseUrl: 'https://api.hyperbolic.xyz/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'hyp-...',
    docUrl: 'https://app.hyperbolic.xyz/settings',
    description: 'Cost-optimized decentralized GPU network',
    quickModels: ['meta-llama/Llama-3.3-70B-Instruct', 'deepseek-ai/DeepSeek-V3'],
  },

  // 3. Routers & Aggregators
  {
    id: 'openrouter',
    name: 'OpenRouter',
    category: 'router',
    model: 'openai/gpt-4o',
    baseUrl: 'https://openrouter.ai/api/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'sk-or-v1-...',
    docUrl: 'https://openrouter.ai/keys',
    description: 'Access 300+ models (Claude, GPT, Gemini, Llama) with 1 key',
    quickModels: ['openai/gpt-4o', 'anthropic/claude-3.5-sonnet', 'google/gemini-2.0-flash-001', 'deepseek/deepseek-chat'],
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow',
    category: 'router',
    model: 'Qwen/Qwen2.5-72B-Instruct',
    baseUrl: 'https://api.siliconflow.cn/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'sk-...',
    docUrl: 'https://cloud.siliconflow.cn/account/ak',
    description: 'Multi-model AI infrastructure in Asia (Qwen, DeepSeek, GLM)',
    quickModels: ['Qwen/Qwen2.5-72B-Instruct', 'deepseek-ai/DeepSeek-V3', 'deepseek-ai/DeepSeek-R1'],
  },
  {
    id: 'dashscope',
    name: 'Alibaba Qwen (DashScope)',
    category: 'router',
    model: 'qwen-max',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'sk-...',
    docUrl: 'https://dashscope.console.aliyun.com/apiKey',
    description: 'Flagship Qwen language models from Alibaba Cloud',
    quickModels: ['qwen-max', 'qwen-plus', 'qwen-turbo'],
  },
  {
    id: 'novita',
    name: 'Novita AI',
    category: 'router',
    model: 'meta-llama/llama-3.1-70b-instruct',
    baseUrl: 'https://api.novita.ai/v3/openai',
    authStrategy: 'bearer_token',
    placeholderKey: 'nv-...',
    docUrl: 'https://novita.ai/dashboard/key',
    description: 'Inference platform for text generation and media AI',
    quickModels: ['meta-llama/llama-3.1-70b-instruct', 'deepseek/deepseek-r1'],
  },
  {
    id: 'perplexity',
    name: 'Perplexity AI',
    category: 'router',
    model: 'sonar-pro',
    baseUrl: 'https://api.perplexity.ai',
    authStrategy: 'bearer_token',
    placeholderKey: 'pplx-...',
    docUrl: 'https://www.perplexity.ai/settings/api',
    description: 'AI models with real-time web search built in',
    quickModels: ['sonar-pro', 'sonar'],
  },
  {
    id: 'azure_openai',
    name: 'Azure OpenAI',
    category: 'router',
    model: 'gpt-4o',
    baseUrl: 'https://YOUR_RESOURCE.openai.azure.com/openai/deployments/YOUR_DEPLOYMENT',
    authStrategy: 'api_key_header',
    placeholderKey: 'azure-api-key...',
    docUrl: 'https://portal.azure.com',
    description: 'Microsoft Azure OpenAI Enterprise with api-key header auth',
    quickModels: ['gpt-4o', 'gpt-4o-mini'],
  },

  // 4. Local / Self-Hosted
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    category: 'local',
    model: 'llama3.2',
    baseUrl: 'http://localhost:11434/v1',
    authStrategy: 'no_auth',
    placeholderKey: '(No API key required)',
    placeholderKeyI18n: 'ai_placeholder_no_key',
    docUrl: 'https://ollama.com',
    description: 'Run local AI models on your machine (100% private)',
    quickModels: ['llama3.2', 'deepseek-r1:8b', 'qwen2.5:7b', 'mistral'],
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    category: 'local',
    model: 'local-model',
    baseUrl: 'http://localhost:1234/v1',
    authStrategy: 'no_auth',
    placeholderKey: '(No API key required)',
    placeholderKeyI18n: 'ai_placeholder_no_key',
    docUrl: 'https://lmstudio.ai',
    description: 'Desktop interface to manage and run local LLMs easily',
    quickModels: ['local-model'],
  },
  {
    id: 'vllm',
    name: 'vLLM (Self-Hosted)',
    category: 'local',
    model: 'meta-llama/Llama-3-8b',
    baseUrl: 'http://localhost:8000/v1',
    authStrategy: 'no_auth',
    placeholderKey: '(Optional API key if auth is enabled)',
    placeholderKeyI18n: 'ai_placeholder_optional_key',
    docUrl: 'https://docs.vllm.ai',
    description: 'High-throughput self-hosted enterprise inference server',
    quickModels: ['meta-llama/Llama-3-8b'],
  },
  {
    id: 'localai',
    name: 'LocalAI',
    category: 'local',
    model: 'gpt-3.5-turbo',
    baseUrl: 'http://localhost:8080/v1',
    authStrategy: 'no_auth',
    placeholderKey: '(No API key required)',
    placeholderKeyI18n: 'ai_placeholder_no_key',
    docUrl: 'https://localai.io',
    description: 'Complete local drop-in replacement for OpenAI',
    quickModels: ['gpt-3.5-turbo', 'gpt-4'],
  },
  {
    id: 'jan',
    name: 'Jan AI (Local)',
    category: 'local',
    model: 'mistral-7b',
    baseUrl: 'http://localhost:1337/v1',
    authStrategy: 'no_auth',
    placeholderKey: '(No API key required)',
    placeholderKeyI18n: 'ai_placeholder_no_key',
    docUrl: 'https://jan.ai',
    description: 'Open-source local AI assistant with local API server',
    quickModels: ['mistral-7b', 'llama-3.2-3b'],
  },
  {
    id: 'custom',
    name: 'Custom (OpenAI-Compatible)',
    nameKey: 'ai_preset_custom_name',
    category: 'local',
    model: 'gpt-4.1',
    baseUrl: 'https://api.example.com/v1',
    authStrategy: 'bearer_token',
    placeholderKey: 'sk-...',
    docUrl: '',
    description: 'Connect any server supporting the OpenAI API specification',
    quickModels: ['gpt-4.1', 'custom-model'],
  },
];

const QUICK_MODELS = [
  'gpt-4.1',
  'gpt-4o',
  'gpt-4o-mini',
  'deepseek-chat',
  'anthropic/claude-3.5-sonnet',
];

export const AiConfigSetup: FC<{
  config?: AiConfigData;
  onSaveSuccess: (updated: any) => void;
}> = ({ config, onSaveSuccess }) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();

  const [activeCategory, setActiveCategory] = useState<PresetCategory>('cloud');
  const [activePreset, setActivePreset] = useState<string>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gemini-2.0-flash-lite');
  const [baseUrl, setBaseUrl] = useState('https://generativelanguage.googleapis.com/v1beta/openai/');
  const [authStrategy, setAuthStrategy] = useState<'bearer_token' | 'api_key_header' | 'no_auth'>('bearer_token');
  const [showKey, setShowKey] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const selectPreset = useCallback((preset: Preset) => {
    setActivePreset(preset.id);
    setModel(preset.model);
    setBaseUrl(preset.baseUrl);
    setAuthStrategy(preset.authStrategy);
    if (preset.authStrategy === 'no_auth') {
      setApiKey('');
    }
  }, []);

  const filteredPresets = useMemo(
    () => PRESETS.filter((p) => p.category === activeCategory),
    [activeCategory]
  );

  const currentPreset = useMemo(
    () => PRESETS.find((p) => p.id === activePreset) || PRESETS[0],
    [activePreset]
  );

  const handleSave = async (
    e?: React.FormEvent | React.MouseEvent | React.KeyboardEvent
  ) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    if (authStrategy !== 'no_auth' && !apiKey.trim()) {
      toaster.show(
        t('ai_api_key_required', 'Please provide an API Key to activate AI'),
        'warning'
      );
      return;
    }

    try {
      setIsSaving(true);
      const res = await fetch('/copilot/config', {
        method: 'POST',
        body: JSON.stringify({
          apiKey: apiKey.trim(),
          model: model.trim() || 'gpt-4.1',
          baseUrl: baseUrl.trim() || '',
          authStrategy,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || t('ai_save_failed', 'Failed to save AI configuration'));
      }

      const updated = await res.json();
      toaster.show(
        t('ai_saved_success', 'AI Assistant configured and activated successfully!'),
        'success'
      );
      onSaveSuccess(updated);
    } catch (err: any) {
      toaster.show(
        err?.message || t('ai_save_failed', 'Failed to save AI configuration'),
        'warning'
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (!config?.isAdmin) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 h-full">
        <div className="bg-newBgColor border border-newTableBorder rounded-2xl p-8 max-w-lg w-full text-center shadow-lg">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center mx-auto mb-4 border border-amber-500/20">
            <svg
              className="w-8 h-8"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>
          <h3 className="text-xl font-semibold mb-2">
            {t('ai_assistant_not_configured', 'AI Assistant is not configured')}
          </h3>
          <p className="text-sm text-textColor/70 mb-4 leading-relaxed">
            {t(
              'ai_assistant_admin_only',
              'AI Assistant is not configured yet. Only administrators can set up the API key. Please contact an instance admin to activate it.'
            )}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex items-center justify-center p-4 sm:p-6 h-full overflow-y-auto">
      <div className="bg-newBgColor border border-newTableBorder rounded-2xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl relative">
        <div className="flex items-center gap-4 mb-6">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-[#612BD3] to-[#9E72FF] text-white flex items-center justify-center shadow-md shrink-0">
            <svg
              className="w-6 h-6"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M13 10V3L4 14h7v7l9-11h-7z"
              />
            </svg>
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-bold">
              {t(
                'ai_assistant_setup_title',
                'Configure AI Assistant (Postiz Copilot)'
              )}
            </h2>
            <p className="text-xs sm:text-sm text-textColor/70 mt-1">
              {t(
                'ai_assistant_setup_desc',
                'Configure your OpenAI API key or compatible AI provider directly here without modifying server configuration files.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          {/* Category Tabs */}
          <div>
            <div className="flex items-center gap-1.5 border-b border-newTableBorder pb-2 mb-3">
              {PRESET_CATEGORIES.map((cat) => (
                <button
                  type="button"
                  key={cat.id}
                  onClick={() => {
                    setActiveCategory(cat.id);
                    const firstInCat = PRESETS.find((p) => p.category === cat.id);
                    if (firstInCat) selectPreset(firstInCat);
                  }}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer',
                    activeCategory === cat.id
                      ? 'bg-[#612BD3] text-white shadow-sm'
                      : 'bg-newBgColorInner text-textColor/70 hover:text-textColor hover:bg-boxHover border border-newTableBorder'
                  )}
                >
                  <span>{cat.icon}</span>
                  <span>{t(`ai_cat_${cat.id}`, cat.label)}</span>
                </button>
              ))}
            </div>

            {/* Provider Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {filteredPresets.map((preset) => (
                <button
                  type="button"
                  key={preset.id}
                  onClick={() => selectPreset(preset)}
                  className={clsx(
                    'p-2.5 rounded-lg text-left border transition-all cursor-pointer flex flex-col justify-between',
                    activePreset === preset.id
                      ? 'bg-[#612BD3]/10 border-[#612BD3] text-[#612BD3] shadow-sm'
                      : 'bg-newBgColorInner border-newTableBorder text-textColor hover:bg-boxHover'
                  )}
                >
                  <div className="font-semibold text-xs flex items-center justify-between">
                    <span>{preset.nameKey ? t(preset.nameKey, preset.name) : preset.name}</span>
                    {preset.authStrategy === 'no_auth' && (
                      <span className="text-[10px] bg-emerald-500/10 text-emerald-600 px-1.5 py-0.5 rounded font-mono">
                        Local
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-textColor/60 truncate mt-1">
                    {t(`ai_preset_${preset.id}_desc`, preset.description)}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* API Key */}
          {authStrategy === 'no_auth' ? (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-lg text-xs text-emerald-600 dark:text-emerald-400 flex items-start gap-2">
              <span className="text-base">💡</span>
              <div>
                <span className="font-semibold">{t('ai_local_model_title', 'Local AI Model:')}</span>{' '}{t('ai_local_model_body', 'No API key required. Ensure your local server (e.g. ollama serve or LM Studio) is running at the Base URL below.')}
              </div>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold uppercase tracking-wider text-textColor/70">
                  {t('api_key_label', 'API Key')}{' '}
                  <span className="text-red-500">*</span>
                </label>
                {currentPreset.docUrl && (
                  <a
                    href={currentPreset.docUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-[#612BD3] hover:underline"
                  >
                    {t('get_api_key_link', 'Get API Key')} &rarr;
                  </a>
                )}
              </div>
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={currentPreset.placeholderKeyI18n ? t(currentPreset.placeholderKeyI18n, currentPreset.placeholderKey) : currentPreset.placeholderKey}
                  required={authStrategy !== 'no_auth'}
                  className="w-full bg-newBgColorInner border border-newTableBorder rounded-lg px-3.5 py-2.5 text-sm text-textColor placeholder:text-textColor/40 focus:outline-none focus:border-[#612BD3] pr-10 font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-textColor/50 hover:text-textColor p-1"
                  aria-label="Toggle password visibility"
                >
                  {showKey ? (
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
                        d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"
                      />
                    </svg>
                  ) : (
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
                        d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                      />
                    </svg>
                  )}
                </button>
              </div>
              <p className="text-[11px] text-textColor/50 mt-1">
                {t(
                  'api_key_stored_securely',
                  'API keys are securely encrypted in the database and only decrypted at runtime.'
                )}
              </p>
            </div>
          )}

          {/* Model Name */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-textColor/70 mb-1.5">
              {t('model_label', 'AI Model')}
            </label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="gemini-2.0-flash-lite, gpt-4.1..."
              className="w-full bg-newBgColorInner border border-newTableBorder rounded-lg px-3.5 py-2.5 text-sm text-textColor placeholder:text-textColor/40 focus:outline-none focus:border-[#612BD3] font-mono mb-2"
            />
            {currentPreset.quickModels && currentPreset.quickModels.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {currentPreset.quickModels.map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => setModel(m)}
                    className={clsx(
                      'text-[11px] px-2.5 py-1 rounded-full border transition-all font-mono cursor-pointer',
                      model === m
                        ? 'bg-[#612BD3] text-white border-[#612BD3]'
                        : 'bg-newBgColorInner border-newTableBorder text-textColor/70 hover:text-textColor hover:bg-boxHover'
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Base URL (Optional) */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-textColor/70 mb-1.5">
              {t('base_url_label', 'API Base URL (Optional)')}
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder={t('ai_base_url_placeholder', 'https://api.openai.com/v1 (leave empty for default OpenAI)')}
              className="w-full bg-newBgColorInner border border-newTableBorder rounded-lg px-3.5 py-2.5 text-sm text-textColor placeholder:text-textColor/40 focus:outline-none focus:border-[#612BD3] font-mono text-xs"
            />
            <p className="text-[11px] text-textColor/50 mt-1">
              {t(
                'base_url_desc',
                'Supports OpenRouter, DeepSeek, Ollama, vLLM, or any OpenAI-compatible reverse proxy.'
              )}
            </p>
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#612BD3] to-[#7B42F6] hover:opacity-95 text-white font-medium text-sm flex items-center justify-center gap-2 shadow-lg shadow-purple-500/20 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <svg
                    className="animate-spin -ml-1 mr-2 h-4 w-4 text-white"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  <span>{t('saving', 'Saving...')}</span>
                </>
              ) : (
                <>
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
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                  <span>
                    {t('save_and_activate_ai', 'Save & Activate AI Assistant')}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const AiConfigModal: FC<{
  isOpen: boolean;
  onClose: () => void;
  config?: AiConfigData;
  onSaveSuccess: (updated: any) => void;
  onDeleteSuccess: () => void;
}> = ({ isOpen, onClose, config, onSaveSuccess, onDeleteSuccess }) => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();

  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(config?.model || 'gpt-4.1');
  const [baseUrl, setBaseUrl] = useState(config?.baseUrl || '');
  const [approvalMode, setApprovalMode] = useState<AiApprovalMode>(
    config?.approvalMode || 'ask'
  );
  const [showKey, setShowKey] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Sync state if config changes
  React.useEffect(() => {
    if (config) {
      setModel(config.model || 'gpt-4.1');
      setBaseUrl(config.baseUrl || '');
      setApprovalMode(config.approvalMode || 'ask');
      setApiKey('');
    }
  }, [config, isOpen]);

  if (!isOpen) return null;

  const handleSave = async (
    e?: React.FormEvent | React.MouseEvent | React.KeyboardEvent
  ) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    try {
      setIsSaving(true);
      const payload: {
        apiKey?: string;
        model?: string;
        baseUrl?: string;
        approvalMode?: AiApprovalMode;
      } = {
        model: model.trim() || 'gpt-4.1',
        baseUrl: baseUrl.trim() || '',
        approvalMode,
      };
      if (apiKey.trim()) {
        payload.apiKey = apiKey.trim();
      }

      const res = await fetch('/copilot/config', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || t('ai_update_failed', 'Failed to update AI configuration'));
      }

      const updated = await res.json();
      toaster.show(
        t('ai_saved_success', 'AI Assistant configured and activated successfully!'),
        'success'
      );
      onSaveSuccess(updated);
      onClose();
    } catch (err: any) {
      toaster.show(
        err?.message || t('ai_save_failed', 'Failed to save AI configuration'),
        'warning'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (
      !confirm(
        t(
          'ai_delete_confirm',
          'Are you sure you want to remove the AI configuration? The AI assistant will stop working until reconfigured.'
        )
      )
    ) {
      return;
    }

    try {
      setIsDeleting(true);
      const res = await fetch('/copilot/config', {
        method: 'DELETE',
      });

      if (!res.ok) {
        throw new Error(t('ai_remove_failed', 'Failed to remove AI configuration'));
      }

      toaster.show(t('ai_deleted_success', 'AI configuration removed!'), 'success');
      onDeleteSuccess();
      onClose();
    } catch (err: any) {
      toaster.show(err?.message || t('ai_remove_failed', 'Failed to remove AI configuration'), 'warning');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-newBgColor border border-newTableBorder rounded-2xl p-6 max-w-lg w-full shadow-2xl relative max-h-[90vh] overflow-y-auto">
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
                  d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                />
              </svg>
            </div>
            <div>
              <h3 className="text-lg font-bold">
                {t('ai_settings_title', 'AI Assistant Configuration')}
              </h3>
              <div className="flex items-center gap-1.5 text-xs text-emerald-500 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {t('ai_active', 'AI Active')}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-textColor/50 hover:text-textColor hover:bg-boxHover transition-all"
          >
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
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <div className="flex flex-col gap-4">
          {/* Current Key Indicator & Replace */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-textColor/70 mb-1.5">
              {t('api_key_label', 'API Key')}
            </label>
            {config?.maskedKey && (
              <div className="mb-2 px-3 py-1.5 rounded-lg bg-newBgColorInner border border-newTableBorder text-xs font-mono text-textColor/80 flex items-center justify-between">
                <span>{t('current_key', 'Current Key')}:</span>
                <span className="font-bold text-[#612BD3]">
                  {config.maskedKey}
                </span>
              </div>
            )}
            <div className="relative">
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={t(
                  'api_key_edit_placeholder',
                  'Enter new key to change (leave blank to keep existing)'
                )}
                className="w-full bg-newBgColorInner border border-newTableBorder rounded-lg px-3.5 py-2.5 text-xs text-textColor placeholder:text-textColor/40 focus:outline-none focus:border-[#612BD3] pr-10 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-textColor/50 hover:text-textColor p-1"
              >
                {showKey ? (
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
                      d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"
                    />
                  </svg>
                ) : (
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
                      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                    />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {/* Model */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-textColor/70 mb-1.5">
              {t('model_label', 'AI Model')}
            </label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="gpt-4.1"
              className="w-full bg-newBgColorInner border border-newTableBorder rounded-lg px-3.5 py-2 text-xs text-textColor placeholder:text-textColor/40 focus:outline-none focus:border-[#612BD3] font-mono mb-1.5"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_MODELS.map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setModel(m)}
                  className={clsx(
                    'text-[10px] px-2 py-0.5 rounded-full border transition-all font-mono',
                    model === m
                      ? 'bg-[#612BD3] text-white border-[#612BD3]'
                      : 'bg-newBgColorInner border-newTableBorder text-textColor/70 hover:text-textColor'
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Base URL */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-textColor/70 mb-1.5">
              {t('base_url_label', 'API Base URL (Optional)')}
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="w-full bg-newBgColorInner border border-newTableBorder rounded-lg px-3.5 py-2 text-xs text-textColor placeholder:text-textColor/40 focus:outline-none focus:border-[#612BD3] font-mono"
            />
          </div>

          <ApprovalModeSelector
            value={approvalMode}
            onChange={setApprovalMode}
            compact
          />

          {/* Actions */}
          <div className="pt-3 border-t border-newTableBorder flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              className="text-xs text-red-500 hover:text-red-600 hover:bg-red-500/10 px-3 py-2 rounded-lg transition-all border border-red-500/20 cursor-pointer"
            >
              {isDeleting
                ? t('deleting', 'Removing...')
                : t('remove_ai_config', 'Remove AI Key')}
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="text-xs px-3.5 py-2 rounded-lg border border-newTableBorder hover:bg-boxHover transition-all text-textColor cursor-pointer"
              >
                {t('cancel', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="text-xs px-4 py-2 rounded-lg bg-[#612BD3] hover:bg-[#5022B8] text-white font-medium transition-all shadow-md cursor-pointer disabled:opacity-50"
              >
                {isSaving
                  ? t('saving', 'Saving...')
                  : t('save_changes', 'Save Changes')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const AiAssistantSettingsCard: FC = () => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();

  const {
    data: config,
    mutate,
    isLoading,
  } = useSWR<AiConfigData>('/copilot/config', async () => {
    const res = await fetch('/copilot/config');
    return res.json();
  });

  const [activeCategory, setActiveCategory] = useState<PresetCategory>('cloud');
  const [activePreset, setActivePreset] = useState<string>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [authStrategy, setAuthStrategy] = useState<'bearer_token' | 'api_key_header' | 'no_auth'>('bearer_token');
  const [approvalMode, setApprovalMode] = useState<AiApprovalMode>('ask');
  const [showKey, setShowKey] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (config) {
      setModel(config.model || 'gemini-3.1-flash-lite');
      setBaseUrl(config.baseUrl || '');
      setAuthStrategy((config.authStrategy as any) || 'bearer_token');
      setApprovalMode(config.approvalMode || 'ask');
      setApiKey('');

      // Auto-detect matching preset
      const matched = PRESETS.find(
        (p) =>
          (p.baseUrl && config.baseUrl && config.baseUrl.includes(p.baseUrl)) ||
          p.model === config.model ||
          (config.model && config.model.includes('gemini') && p.id === 'gemini')
      );
      if (matched) {
        setActivePreset(matched.id);
        setActiveCategory(matched.category);
      }
    }
  }, [config]);

  const selectPreset = useCallback((preset: Preset) => {
    setActivePreset(preset.id);
    setModel(preset.model);
    setBaseUrl(preset.baseUrl);
    setAuthStrategy(preset.authStrategy);
    if (preset.authStrategy === 'no_auth') {
      setApiKey('');
    }
  }, []);

  const filteredPresets = useMemo(
    () => PRESETS.filter((p) => p.category === activeCategory),
    [activeCategory]
  );

  const currentPreset = useMemo(
    () => PRESETS.find((p) => p.id === activePreset) || PRESETS[0],
    [activePreset]
  );

  const handleSave = async (
    e?: React.FormEvent | React.MouseEvent | React.KeyboardEvent
  ) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();
    if (!config?.isConfigured && authStrategy !== 'no_auth' && !apiKey.trim()) {
      toaster.show(
        t('ai_api_key_required', 'Please provide an API Key to activate AI'),
        'warning'
      );
      return;
    }

    try {
      setIsSaving(true);
      const payload: {
        apiKey?: string;
        model?: string;
        baseUrl?: string;
        authStrategy?: string;
        approvalMode?: AiApprovalMode;
      } = {
        model: model.trim() || 'gemini-3.1-flash-lite',
        baseUrl: baseUrl.trim() || '',
        authStrategy,
        approvalMode,
      };
      if (apiKey.trim()) {
        payload.apiKey = apiKey.trim();
      }

      const res = await fetch('/copilot/config', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.message || t('ai_save_failed', 'Failed to save AI configuration'));
      }

      await mutate();
      setApiKey('');
      toaster.show(
        t('ai_saved_success', 'AI Assistant configured and activated successfully!'),
        'success'
      );
    } catch (err: any) {
      toaster.show(
        err?.message || t('ai_save_failed', 'Failed to save AI configuration'),
        'warning'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (
      !confirm(
        t(
          'ai_delete_confirm',
          'Are you sure you want to remove the AI configuration? The AI assistant will stop working until reconfigured.'
        )
      )
    ) {
      return;
    }

    try {
      setIsDeleting(true);
      const res = await fetch('/copilot/config', {
        method: 'DELETE',
      });

      if (!res.ok) {
        throw new Error(t('ai_remove_failed', 'Failed to remove AI configuration'));
      }

      await mutate();
      setApiKey('');
      toaster.show(t('ai_deleted_success', 'AI configuration removed!'), 'success');
    } catch (err: any) {
      toaster.show(err?.message || t('ai_remove_failed', 'Failed to remove AI configuration'), 'warning');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="bg-newBgColorInnerInner rounded-[12px] border border-newBorder overflow-hidden">
      {/* Header Bar */}
      <div className="bg-newBgColorInner px-[20px] mobile:px-[14px] py-[14px] border-b border-newBorder flex items-start justify-between gap-[12px] mobile:flex-col">
        <div className="flex items-start gap-[12px]">
          <div className="w-[38px] h-[38px] rounded-[10px] bg-gradient-to-tr from-[#612BD3] to-[#8E51FF] text-white flex items-center justify-center shrink-0 shadow-sm mt-[2px]">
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
                d="M13 10V3L4 14h7v7l9-11h-7z"
              />
            </svg>
          </div>
          <div>
            <div className="text-[15px] font-[600] flex items-center gap-[8px]">
              <span>
                {t('ai_assistant_setup_title', 'Configure AI Assistant (Postiz Copilot)')}
              </span>
              {config?.isConfigured ? (
                <span className="inline-flex items-center gap-[5px] px-[8px] py-[2px] rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                  <span className="w-[6px] h-[6px] rounded-full bg-emerald-500 inline-block animate-pulse" />
                  {t('ai_active', 'AI Active')}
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
                'ai_assistant_setup_desc',
                'Configure your OpenAI API key or compatible AI provider directly here without modifying server configuration files.'
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-[10px] shrink-0 pt-[2px]">
          {currentPreset.docUrl && (
            <a
              href={currentPreset.docUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[12px] text-[#612BD3] dark:text-customColor11 hover:underline flex items-center gap-[4px] font-medium"
            >
              <span>{t('get_api_key_link', 'Get API Key')}</span>
              <span>↗</span>
            </a>
          )}
        </div>
      </div>

      {/* Card Body */}
      <div className="p-[20px] mobile:p-[14px]">
        {isLoading ? (
          <div className="flex items-center justify-center p-[30px] text-customColor18 text-[13px]">
            {t('loading', 'Loading')}
          </div>
        ) : !config?.isAdmin ? (
          <div className="p-[16px] rounded-[8px] bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-[13px] flex items-center gap-[10px]">
            <svg
              className="w-5 h-5 shrink-0"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
            <span>
              {t(
                'ai_admin_only_short',
                'Only Administrators (Admin) have permission to configure AI settings.'
              )}
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-[18px]">
            {/* Category Tabs */}
            <div className="flex flex-col gap-[8px]">
              <div className="flex items-center gap-[6px] border-b border-newBorder pb-[8px] overflow-x-auto scrollbar-none">
                {PRESET_CATEGORIES.map((cat) => (
                  <button
                    type="button"
                    key={cat.id}
                    onClick={() => {
                      setActiveCategory(cat.id);
                      const firstInCat = PRESETS.find((p) => p.category === cat.id);
                      if (firstInCat) selectPreset(firstInCat);
                    }}
                    className={clsx(
                      'px-[12px] py-[6px] rounded-[8px] text-[12px] font-semibold flex items-center gap-[6px] transition-all cursor-pointer shrink-0',
                      activeCategory === cat.id
                        ? 'bg-[#612BD3] text-white shadow-sm'
                        : 'bg-newBgColorInner text-customColor18 hover:text-textColor hover:bg-boxHover border border-newBorder'
                    )}
                  >
                    <span>{cat.icon}</span>
                    <span>{t(`ai_cat_${cat.id}`, cat.label)}</span>
                  </button>
                ))}
              </div>

              {/* Provider Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-[8px]">
                {filteredPresets.map((preset) => (
                  <button
                    type="button"
                    key={preset.id}
                    onClick={() => selectPreset(preset)}
                    className={clsx(
                      'p-[10px] rounded-[8px] text-left border transition-all cursor-pointer flex flex-col justify-between',
                      activePreset === preset.id
                        ? 'bg-[#612BD3]/10 border-[#612BD3] text-[#612BD3] dark:text-[#a580ff] shadow-sm'
                        : 'bg-newBgColorInner border-newBorder text-textColor hover:bg-boxHover'
                    )}
                  >
                    <div className="font-semibold text-[12px] flex items-center justify-between">
                      <span>{preset.nameKey ? t(preset.nameKey, preset.name) : preset.name}</span>
                      {preset.authStrategy === 'no_auth' && (
                        <span className="text-[10px] bg-emerald-500/10 text-emerald-600 px-[5px] py-[1px] rounded font-mono">
                          Local
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-customColor18 truncate mt-[4px]">
                      {t(`ai_preset_${preset.id}_desc`, preset.description)}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* API Key Field or Local Notice */}
            {authStrategy === 'no_auth' ? (
              <div className="p-[12px] bg-emerald-500/10 border border-emerald-500/20 rounded-[8px] text-[12px] text-emerald-600 dark:text-emerald-400 flex items-start gap-[8px]">
                <span className="text-base">💡</span>
                <div>
                  <span className="font-semibold">{t('ai_local_model_title', 'Local AI Model:')}</span>{' '}{t('ai_local_model_body', 'No API key required. Ensure your local server (e.g. ollama serve or LM Studio) is running at the Base URL below.')}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-[6px]">
                <div className="flex items-center justify-between">
                  <label className="text-[12px] font-[600] uppercase tracking-wider text-customColor18">
                    {t('api_key_label', 'API Key')}{' '}
                    {!config?.isConfigured && <span className="text-red-500">*</span>}
                  </label>
                  {config?.maskedKey && (
                    <span className="text-[11px] font-mono text-textColor/70 flex items-center gap-[6px] bg-newBgColorInner px-[8px] py-[2px] rounded border border-newBorder">
                      <span>{t('current_key', 'Current Key')}:</span>
                      <span className="font-bold text-[#612BD3] dark:text-[#a580ff]">
                        {config.maskedKey}
                      </span>
                    </span>
                  )}
                </div>
                <div className="relative flex items-center">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSave(e);
                      }
                    }}
                    placeholder={
                      config?.isConfigured
                        ? t(
                            'api_key_edit_placeholder',
                            'Enter new key to change (leave blank to keep existing)'
                          )
                        : currentPreset.placeholderKeyI18n
                          ? t(currentPreset.placeholderKeyI18n, currentPreset.placeholderKey)
                          : currentPreset.placeholderKey
                    }
                    className="w-full bg-newBgColorInner border border-newBorder rounded-[8px] px-[14px] py-[8px] text-[13px] text-textColor placeholder:text-customColor18 focus:outline-none focus:border-[#612BD3] pr-[40px] font-mono transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(!showKey)}
                    className="absolute right-[10px] text-customColor18 hover:text-textColor p-[4px] cursor-pointer"
                    aria-label="Toggle password visibility"
                  >
                    {showKey ? (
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
                          d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18"
                        />
                      </svg>
                    ) : (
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
                          d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                        />
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                        />
                      </svg>
                    )}
                  </button>
                </div>
                <span className="text-[11px] text-customColor18">
                  {t(
                    'api_key_stored_securely',
                    'API keys are securely encrypted in the database and only decrypted at runtime.'
                  )}
                </span>
              </div>
            )}

            {/* Model Name Field */}
            <div className="flex flex-col gap-[6px]">
              <label className="text-[12px] font-[600] uppercase tracking-wider text-customColor18">
                {t('model_label', 'AI Model')}
              </label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSave(e);
                  }
                }}
                placeholder="gemini-2.0-flash-lite, gpt-4.1..."
                className="w-full bg-newBgColorInner border border-newBorder rounded-[8px] px-[14px] py-[8px] text-[13px] text-textColor placeholder:text-customColor18 focus:outline-none focus:border-[#612BD3] font-mono transition-colors"
              />
              {currentPreset.quickModels && currentPreset.quickModels.length > 0 && (
                <div className="flex flex-wrap gap-[6px] pt-[2px]">
                  {currentPreset.quickModels.map((m) => (
                    <button
                      type="button"
                      key={m}
                      onClick={() => setModel(m)}
                      className={clsx(
                        'text-[11px] px-[10px] py-[3px] rounded-full border transition-all font-mono cursor-pointer',
                        model === m
                          ? 'bg-[#612BD3] text-white border-[#612BD3]'
                          : 'bg-newBgColorInner border-newBorder text-customColor18 hover:text-textColor hover:bg-boxHover'
                      )}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Base URL Field */}
            <div className="flex flex-col gap-[6px]">
              <label className="text-[12px] font-[600] uppercase tracking-wider text-customColor18">
                {t('base_url_label', 'API Base URL (Optional)')}
              </label>
              <input
                type="text"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSave(e);
                  }
                }}
                placeholder={t('ai_base_url_placeholder', 'https://api.openai.com/v1 (leave empty for default OpenAI)')}
                className="w-full bg-newBgColorInner border border-newBorder rounded-[8px] px-[14px] py-[8px] text-[13px] text-textColor placeholder:text-customColor18 focus:outline-none focus:border-[#612BD3] font-mono transition-colors"
              />
              <span className="text-[11px] text-customColor18">
                {t(
                  'base_url_desc',
                  'Supports OpenRouter, DeepSeek, Ollama, vLLM, or any OpenAI-compatible reverse proxy.'
                )}
              </span>
            </div>

            {/* Approval Mode Setting */}
            <ApprovalModeSelector
              value={approvalMode}
              onChange={setApprovalMode}
            />

            {/* Admin Note */}
            <div className="rounded-[8px] border border-newBorder bg-newBgColorInner px-[14px] py-[10px] text-[12px] text-customColor18 leading-relaxed">
              <span className="font-[600] text-textColor">
                {t('ai_admin_note_title', 'Operational note: ')}
              </span>
              {t(
                'ai_admin_note_body',
                'API Keys are encrypted before storage and take effect immediately. Approval Mode applies to interactive chat at /agents; background AI Routines and Telegram Intake enforce their own safe output policies (Draft by default).'
              )}
            </div>

            {/* Action Buttons */}
            <div className="pt-[6px] border-t border-newBorder flex items-center justify-between gap-[12px] flex-wrap">
              {config?.isConfigured ? (
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="px-[16px] h-[36px] bg-red-500/10 text-red-500 hover:bg-red-500/20 border border-red-500/20 transition-colors rounded-[8px] text-[13px] font-[600] flex items-center gap-[6px] cursor-pointer disabled:opacity-50"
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
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                  <span>
                    {isDeleting
                      ? t('deleting', 'Removing...')
                      : t('remove_ai_config', 'Remove AI Key')}
                  </span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-[10px]">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-[18px] h-[36px] bg-[#612BD3] hover:bg-[#5520CB] text-white transition-colors rounded-[8px] text-[13px] font-[600] flex items-center gap-[6px] cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  {isSaving ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>{t('saving', 'Saving...')}</span>
                    </>
                  ) : (
                    <>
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
                          d="M5 13l4 4L19 7"
                        />
                      </svg>
                      <span>
                        {config?.isConfigured
                          ? t('save_changes', 'Save Changes')
                          : t('save_and_activate_ai', 'Save & Activate AI Assistant')}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

