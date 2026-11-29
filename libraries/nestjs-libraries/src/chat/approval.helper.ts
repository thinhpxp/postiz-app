import { z } from 'zod';

export type AiApprovalMode = 'ask' | 'auto_draft' | 'full';

export type ApprovalActionKind =
  | 'draft_post'
  | 'schedule_post'
  | 'publish_now'
  | 'update_post_settings'
  | 'delete_post'
  | 'save_brand_memory';

export const approvalRequiredOutputSchema = z.object({
  requiresApproval: z.literal(true),
  approvalMode: z.string(),
  actionType: z.string(),
  summary: z.string(),
  details: z.any(),
  instruction: z.string(),
});

export function normalizeApprovalMode(raw?: string | null): AiApprovalMode {
  if (raw === 'auto_draft' || raw === 'full') return raw;
  return 'ask';
}

export function getApprovalContext(context: any): {
  isUi: boolean;
  approvalMode: AiApprovalMode;
} {
  const isUi =
    String((context?.requestContext as any)?.get('ui') || '') === 'true';
  const rawMode =
    ((context?.requestContext as any)?.get('approvalMode') as string) ||
    process.env.AI_APPROVAL_MODE ||
    'ask';
  return {
    isUi,
    approvalMode: normalizeApprovalMode(rawMode),
  };
}

export function requiresUserApproval(
  actionKind: ApprovalActionKind,
  context: any,
  approvedFlag?: boolean
): { required: boolean; approvalMode: AiApprovalMode } {
  const { isUi, approvalMode } = getApprovalContext(context);
  if (!isUi || approvedFlag === true || approvalMode === 'full') {
    return { required: false, approvalMode };
  }
  if (approvalMode === 'auto_draft') {
    if (actionKind === 'draft_post' || actionKind === 'save_brand_memory') {
      return { required: false, approvalMode };
    }
    return { required: true, approvalMode };
  }
  return { required: true, approvalMode };
}

export function checkRoutineOutputPolicy(
  actionKind: ApprovalActionKind,
  context: any
): { allowed: boolean; coerceToDraft?: boolean; reason?: string } {
  const rawMode = String(
    (context?.requestContext as any)?.get('routineOutputMode') || ''
  ).trim();
  if (!rawMode) {
    return { allowed: true };
  }
  if (rawMode === 'notify_only') {
    return {
      allowed: false,
      reason:
        'Action blocked: Routine outputMode is "notify_only". Summarize findings in text only without creating, updating, or deleting posts or Brand Memory.',
    };
  }
  if (rawMode === 'draft_only') {
    if (actionKind === 'draft_post') {
      return { allowed: true };
    }
    if (actionKind === 'schedule_post' || actionKind === 'publish_now') {
      return {
        allowed: true,
        coerceToDraft: true,
        reason:
          'Routine outputMode is "draft_only"; coerced post type to "draft".',
      };
    }
    return {
      allowed: false,
      reason:
        'Action blocked: Routine outputMode is "draft_only"; only creating drafts is permitted in background runs.',
    };
  }
  if (rawMode === 'auto_schedule') {
    if (actionKind === 'delete_post' || actionKind === 'save_brand_memory') {
      return {
        allowed: false,
        reason:
          'Action blocked: Background routines cannot delete existing posts or overwrite Brand Memory.',
      };
    }
    return { allowed: true };
  }
  return { allowed: true };
}

export function buildApprovalRequiredResponse(params: {
  approvalMode: AiApprovalMode;
  actionType: ApprovalActionKind;
  summary: string;
  details: any;
  retryToolName: string;
}) {
  return {
    requiresApproval: true as const,
    approvalMode: params.approvalMode,
    actionType: params.actionType,
    summary: params.summary,
    details: params.details,
    instruction: `Call client tool approveAction FIRST to display an interactive confirmation card to the user. Only call ${params.retryToolName} again with approved=true after approveAction returns approved=true.`,
  };
}

