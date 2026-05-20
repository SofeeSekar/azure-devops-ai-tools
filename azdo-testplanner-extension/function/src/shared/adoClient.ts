import * as azdev from 'azure-devops-node-api';
import { WorkItemTypeFieldsExpandLevel } from 'azure-devops-node-api/interfaces/WorkItemTrackingInterfaces.js';
import { TestSuiteType } from 'azure-devops-node-api/interfaces/TestPlanInterfaces.js';

function getConfig() {
  const org = process.env.ADO_ORG;
  const project = process.env.ADO_PROJECT;
  const pat = process.env.ADO_PAT;
  if (!org || !project || !pat) throw new Error('Missing ADO_ORG, ADO_PROJECT or ADO_PAT env vars.');
  return { org, project, pat };
}

function getConnection() {
  const { org, pat } = getConfig();
  const orgUrl = org.includes('.') ? `https://${org}` : `https://${org}.visualstudio.com`;
  return new azdev.WebApi(orgUrl, azdev.getPersonalAccessTokenHandler(pat));
}

// ── PBI ─────────────────────────────────────────────────────────────────────

function stripHtml(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n').replace(/<li>/gi, '- ')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

export async function fetchPbi(pbiId: number) {
  const { project } = getConfig();
  const conn = getConnection();
  const witClient = await conn.getWorkItemTrackingApi();
  const fields = ['System.Id', 'System.Title', 'System.Description',
    'Microsoft.VSTS.Common.AcceptanceCriteria', 'System.State',
    'System.IterationPath', 'System.AreaPath', 'System.WorkItemType'];
  const wi = await witClient.getWorkItem(pbiId, fields, undefined, undefined, project);
  if (!wi?.fields) throw new Error(`PBI #${pbiId} not found.`);
  return {
    id: pbiId,
    type: wi.fields['System.WorkItemType'] ?? '',
    title: wi.fields['System.Title'] ?? '',
    description: stripHtml(wi.fields['System.Description']),
    acceptanceCriteria: stripHtml(wi.fields['Microsoft.VSTS.Common.AcceptanceCriteria']),
    state: wi.fields['System.State'] ?? '',
    iterationPath: wi.fields['System.IterationPath'] ?? '',
    areaPath: wi.fields['System.AreaPath'] ?? '',
  };
}

// ── Required fields ──────────────────────────────────────────────────────────

const BUILT_IN_PREFIXES = ['System.', 'Microsoft.VSTS.TCM.', 'Microsoft.VSTS.Common.Priority'];

export async function fetchRequiredFields(types = ['Test Plan', 'Test Case']) {
  const { project } = getConfig();
  const conn = getConnection();
  const witClient = await conn.getWorkItemTrackingApi();
  const results = [];
  for (const type of types) {
    const fields = await witClient.getWorkItemTypeFieldsWithReferences(
      project, type, WorkItemTypeFieldsExpandLevel.AllowedValues
    );
    const required = fields
      .filter(f => f.alwaysRequired && !BUILT_IN_PREFIXES.some(p => (f.referenceName ?? '').startsWith(p)))
      .map(f => ({
        displayName: f.name ?? f.referenceName ?? '',
        referenceName: f.referenceName ?? '',
        defaultValue: f.defaultValue != null ? String(f.defaultValue) : null,
        allowedValues: Array.isArray(f.allowedValues) ? f.allowedValues.map(String) : [],
      }));
    results.push({ workItemType: type, requiredFields: required });
  }
  return results;
}

// ── Test plan creation ───────────────────────────────────────────────────────

function buildStepsXml(steps: Array<{ action: string; expected: string }>) {
  const items = steps.map((s, i) =>
    `<step id="${i + 2}" type="ActionStep">` +
    `<parameterizedString isformatted="true">${escXml(s.action)}</parameterizedString>` +
    `<parameterizedString isformatted="true">${escXml(s.expected)}</parameterizedString>` +
    `<description/></step>`).join('');
  return `<steps id="0" last="${steps.length + 1}">${items}</steps>`;
}

function escXml(s: string) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

export interface TestCaseInput {
  title: string;
  priority: number;
  steps: Array<{ action: string; expected: string }>;
}

export async function createDraftPlan(opts: {
  pbiId: number;
  planName: string;
  suiteName: string;
  iterationPath: string;
  testCases: TestCaseInput[];
  customFields?: Record<string, string | number>;
}) {
  const { project, org } = getConfig();
  const conn = getConnection();
  const witClient = await conn.getWorkItemTrackingApi();
  const testPlanClient = await conn.getTestPlanApi();

  const plan = await testPlanClient.createTestPlan(
    { name: opts.planName, iteration: opts.iterationPath, state: 'Inactive' }, project
  );
  const planId = plan.id!;
  const rootSuite = plan.rootSuite!;

  if (opts.customFields && Object.keys(opts.customFields).length > 0) {
    try {
      await witClient.updateWorkItem(null as any,
        Object.entries(opts.customFields).map(([k, v]) => ({ op: 'add', path: `/fields/${k}`, value: v })),
        planId);
    } catch { /* non-fatal */ }
  }

  const suite = await testPlanClient.createTestSuite(
    { name: opts.suiteName, suiteType: TestSuiteType.StaticTestSuite,
      parentSuite: { id: rootSuite.id, name: rootSuite.name ?? opts.planName } },
    project, planId
  );
  const suiteId = suite.id!;

  const testCaseIds: number[] = [];
  for (const tc of opts.testCases) {
    const patchDoc: any[] = [
      { op: 'add', path: '/fields/System.Title', value: tc.title },
      { op: 'add', path: '/fields/Microsoft.VSTS.TCM.Steps', value: buildStepsXml(tc.steps) },
      { op: 'add', path: '/fields/Microsoft.VSTS.Common.Priority', value: tc.priority },
    ];
    if (opts.customFields) {
      for (const [k, v] of Object.entries(opts.customFields)) {
        patchDoc.push({ op: 'add', path: `/fields/${k}`, value: v });
      }
    }
    const wi = await witClient.createWorkItem(null as any, patchDoc, project, 'Test Case');
    testCaseIds.push(wi.id!);
  }

  await testPlanClient.addTestCasesToSuite(
    testCaseIds.map(id => ({ workItem: { id } })), project, planId, suiteId
  );

  return {
    planId, planName: opts.planName, suiteId, testCaseIds,
    planUrl: `https://${org}/${project}/_testPlans/define?planId=${planId}`,
  };
}

export async function activatePlan(planId: number) {
  const { project, org } = getConfig();
  const conn = getConnection();
  const testPlanClient = await conn.getTestPlanApi();
  const existing = await testPlanClient.getTestPlanById(project, planId);
  const updated = await testPlanClient.updateTestPlan(
    { name: existing.name!, iteration: existing.iteration!, state: 'Active' },
    project, planId
  );
  return {
    planId, planName: updated.name ?? '', state: updated.state ?? 'Active',
    planUrl: `https://${org}/${project}/_testPlans/define?planId=${planId}`,
  };
}
