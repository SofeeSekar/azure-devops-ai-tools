import { z } from 'zod';
import { getTestPlanClient, getProject, getOrg } from '../azdo/client.js';

export const approvePlanSchema = z.object({
  plan_id: z.number().int().positive().describe('The test plan ID to activate (returned by create_draft_test_plan)'),
});

export type ApprovePlanInput = z.infer<typeof approvePlanSchema>;

export interface ApproveResult {
  planId: number;
  planName: string;
  state: string;
  planUrl: string;
}

export async function approveTestPlan(input: ApprovePlanInput): Promise<ApproveResult> {
  const testPlanClient = await getTestPlanClient();
  const project = getProject();
  const org = getOrg();

  const existing = await testPlanClient.getTestPlanById(project, input.plan_id);
  if (!existing?.name || !existing?.iteration) {
    throw new Error(`Test plan #${input.plan_id} not found or missing required fields.`);
  }

  const updated = await testPlanClient.updateTestPlan(
    {
      name: existing.name,
      iteration: existing.iteration,
      state: 'Active',
    },
    project,
    input.plan_id
  );

  return {
    planId: input.plan_id,
    planName: updated.name ?? existing.name,
    state: updated.state ?? 'Active',
    planUrl: `https://${org}/${project}/_testPlans/define?planId=${input.plan_id}`,
  };
}
