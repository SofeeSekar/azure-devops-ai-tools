import { z } from 'zod';
import { TestSuiteType } from 'azure-devops-node-api/interfaces/TestPlanInterfaces.js';
import { getTestPlanClient, getWorkItemClient, getProject, getOrg } from '../azdo/client.js';

export const testCaseSchema = z.object({
  title: z.string().describe('Test case title'),
  steps: z.array(z.object({
    action: z.string().describe('The action to perform'),
    expected: z.string().describe('The expected result'),
  })).describe('Step-by-step test actions and expected results'),
  priority: z.number().int().min(1).max(4).default(2).describe('Priority: 1=Critical, 2=High, 3=Medium, 4=Low'),
});

export const createDraftSchema = z.object({
  pbi_id: z.number().int().positive().describe('The PBI ID this test plan covers'),
  plan_name: z.string().describe('Name for the test plan (e.g. "PBI #123 - Login with SSO")'),
  suite_name: z.string().describe('Name for the test suite within the plan'),
  iteration_path: z.string().describe('Azure DevOps iteration path, e.g. "MyProject\\Sprint 1". Use the project name alone (e.g. "MyProject") for the root iteration.'),
  custom_fields: z.record(z.string(), z.union([z.string(), z.number()])).optional().describe(
    'Any custom required fields on your ADO process template. Use the field reference name as the key, e.g. {"Custom.ExecutiveProcess": "Default"}. Applied to both the test plan and each test case work item.'
  ),
  test_cases: z.array(testCaseSchema).min(1).describe('The test cases to create'),
});

export type CreateDraftInput = z.infer<typeof createDraftSchema>;

export interface DraftResult {
  planId: number;
  planName: string;
  suiteId: number;
  testCaseIds: number[];
  planUrl: string;
}

function buildStepsXml(steps: Array<{ action: string; expected: string }>): string {
  const stepItems = steps.map((s, i) =>
    `<step id="${i + 2}" type="ActionStep">` +
    `<parameterizedString isformatted="true">${escapeXml(s.action)}</parameterizedString>` +
    `<parameterizedString isformatted="true">${escapeXml(s.expected)}</parameterizedString>` +
    `<description/></step>`
  ).join('');
  return `<steps id="0" last="${steps.length + 1}">${stepItems}</steps>`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function createDraftTestPlan(input: CreateDraftInput): Promise<DraftResult> {
  const testPlanClient = await getTestPlanClient();
  const witClient = await getWorkItemClient();
  const project = getProject();
  const org = getOrg();

  // 1. Create the test plan (Inactive = draft, not yet visible to team)
  const plan = await testPlanClient.createTestPlan(
    {
      name: input.plan_name,
      iteration: input.iteration_path,
      state: 'Inactive',
    },
    project
  );

  const planId = plan.id;
  const rootSuite = plan.rootSuite;

  if (!planId || !rootSuite?.id) {
    throw new Error('ADO did not return a plan ID or root suite — check your PAT permissions (Test Management: Read & Write).');
  }

  // 2. Create a named child suite under the root suite
  const suite = await testPlanClient.createTestSuite(
    {
      name: input.suite_name,
      suiteType: TestSuiteType.StaticTestSuite,
      parentSuite: { id: rootSuite.id, name: rootSuite.name ?? input.plan_name },
    },
    project,
    planId
  );

  const suiteId = suite.id;
  if (!suiteId) throw new Error('Failed to create test suite — no ID returned.');

  // 3. Apply custom fields to the test plan work item (best-effort)
  if (input.custom_fields && Object.keys(input.custom_fields).length > 0) {
    try {
      const customPatch = Object.entries(input.custom_fields).map(([key, value]) => ({
        op: 'add', path: `/fields/${key}`, value,
      }));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await witClient.updateWorkItem(null as any, customPatch, planId);
    } catch {
      // non-fatal — custom fields on test plan may not all be required
    }
  }

  // 4. Create test case work items
  const testCaseIds: number[] = [];

  for (const tc of input.test_cases) {
    const stepsXml = buildStepsXml(tc.steps);
    const patchDoc: Array<{ op: string; path: string; value: unknown }> = [
      { op: 'add', path: '/fields/System.Title', value: tc.title },
      { op: 'add', path: '/fields/Microsoft.VSTS.TCM.Steps', value: stepsXml },
      { op: 'add', path: '/fields/Microsoft.VSTS.Common.Priority', value: tc.priority },
    ];

    if (input.custom_fields) {
      for (const [key, value] of Object.entries(input.custom_fields)) {
        patchDoc.push({ op: 'add', path: `/fields/${key}`, value });
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const workItem = await witClient.createWorkItem(null as any, patchDoc, project, 'Test Case');
    if (!workItem.id) throw new Error(`Failed to create test case: "${tc.title}"`);
    testCaseIds.push(workItem.id);
  }

  // 5. Link test cases to the suite
  await testPlanClient.addTestCasesToSuite(
    testCaseIds.map(id => ({ workItem: { id } })),
    project,
    planId,
    suiteId
  );

  // 6. Add relation back to source PBI (best-effort, non-fatal)
  try {
    await witClient.updateWorkItem(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      null as any,
      [{
        op: 'add',
        path: '/relations/-',
        value: {
          rel: 'System.LinkTypes.Related',
          url: `https://${org}/${project}/_apis/wit/workItems/${input.pbi_id}`,
          attributes: { comment: 'Generated test plan for this PBI' },
        },
      }],
      planId
    );
  } catch {
    // non-fatal — plan still created successfully
  }

  return {
    planId,
    planName: input.plan_name,
    suiteId,
    testCaseIds,
    planUrl: `https://${org}/${project}/_testPlans/define?planId=${planId}`,
  };
}
