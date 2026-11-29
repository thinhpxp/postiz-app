import { proxyActivities } from '@temporalio/workflow';
import type { AiRoutineActivity } from '@gitroom/orchestrator/activities/ai.routine.activity';

const { runAiRoutine } = proxyActivities<AiRoutineActivity>({
  startToCloseTimeout: '6 minutes',
  taskQueue: 'main',
  retry: {
    maximumAttempts: 1,
  },
});

export async function aiRoutineWorkflow(input: {
  routineId: string;
  triggeredBy?: 'schedule' | 'manual';
}) {
  return runAiRoutine(input);
}

