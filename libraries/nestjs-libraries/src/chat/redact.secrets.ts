export interface RedactResult {
  redactedText: string;
  hadSecrets: boolean;
}

const SECRET_REPLACEMENT = '«redacted»';

const TOKEN_PATTERNS: RegExp[] = [
  // PEM Private Keys
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  // OpenAI, Anthropic, OpenRouter, generic sk- keys (min 12 chars after sk-)
  /\bsk-(?:proj-|ant-|or-v1-)?[A-Za-z0-9_-]{12,}\b/g,
  // Google API / Gemini keys
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  // GitHub tokens
  /\b(?:gh[pousr]|github_pat)_[A-Za-z0-9_]{20,}\b/g,
  // Slack tokens
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
  // Groq, Perplexity, HuggingFace, xAI
  /\b(?:gsk|hf)_[A-Za-z0-9]{16,}\b/g,
  /\b(?:pplx|xai)-[A-Za-z0-9_-]{16,}\b/g,
  // Meta / Facebook / Google OAuth tokens
  /\bEAA[A-Za-z0-9]{20,}\b/g,
  /\bAQ[A-Za-z0-9_-]{30,}\b/g,
  // Telegram bot tokens (digits:alphanumeric)
  /\b\d{8,12}:[A-Za-z0-9_-]{30,}\b/g,
];

/**
 * Redact API keys, access tokens, private keys, and credential assignments
 * before persisting memory or exporting team profiles.
 */
export function redactSecrets(input: string): RedactResult {
  if (!input) {
    return { redactedText: input || '', hadSecrets: false };
  }

  let output = input;
  let hadSecrets = false;

  const replaceWithFlag = (regex: RegExp, replacer: string | ((...args: string[]) => string)) => {
    const next = output.replace(regex, (...args) => {
      hadSecrets = true;
      return typeof replacer === 'function' ? replacer(...args) : replacer;
    });
    output = next;
  };

  for (const pattern of TOKEN_PATTERNS) {
    replaceWithFlag(pattern, SECRET_REPLACEMENT);
  }

  // Bearer tokens
  replaceWithFlag(
    /\bBearer\s+[A-Za-z0-9._~+/-]{12,}=*/gi,
    `Bearer ${SECRET_REPLACEMENT}`
  );

  // Connection strings with inline passwords
  replaceWithFlag(
    /\b(postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/([^:\s/]+):([^@\s]+)@/gi,
    (_m, proto, user) => `${proto}://${user}:${SECRET_REPLACEMENT}@`
  );

  // Explicit key=value or key: value assignments for sensitive field names
  replaceWithFlag(
    /\b(api[_-]?key|api[_-]?secret|access[_-]?token|refresh[_-]?token|client[_-]?secret|bot[_-]?token|webhook[_-]?secret|app[_-]?secret|zalo[_-]?(?:oa[_-]?)?token|secret[_-]?key|password|passwd)\s*([:=])\s*(['"]?)([^\s'"\n,;]{6,})\3/gi,
    (full, key, sep, quote, val) => {
      if (val === SECRET_REPLACEMENT) {
        return full;
      }
      return `${key}${sep}${quote}${SECRET_REPLACEMENT}${quote}`;
    }
  );

  return {
    redactedText: output,
    hadSecrets,
  };
}

export function redactSecretsText(input: string): string {
  return redactSecrets(input).redactedText;
}

