#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { getPbi, getPbiSchema, formatPbiForPrompt } from './tools/get-pbi.js';
import { createDraftTestPlan, createDraftSchema } from './tools/create-draft.js';
import { approveTestPlan, approvePlanSchema } from './tools/approve-plan.js';
import { listRequiredFields, listRequiredFieldsSchema, formatRequiredFields } from './tools/list-required-fields.js';
import { getTestPlanQuestionnaire, questionnaireSchema } from './tools/questionnaire.js';
import { generateTestPlanExcel, generateExcelSchema } from './tools/generate-excel.js';

const server = new McpServer({
  name: 'azdo-testplanner',
  version: '1.0.0',
});

// ── Tool 1: Read a PBI from Azure DevOps ────────────────────────────────────
server.tool(
  'get_pbi',
  'Fetch a Product Backlog Item (PBI) from Azure DevOps by ID. Returns title, description, and acceptance criteria formatted for test plan generation.',
  getPbiSchema.shape,
  async (input) => {
    const pbi = await getPbi(input);
    return {
      content: [{
        type: 'text',
        text: formatPbiForPrompt(pbi),
      }],
    };
  }
);

// ── Tool 2: Create draft test plan ──────────────────────────────────────────
server.tool(
  'create_draft_test_plan',
  [
    '⚠️ ADVANCED / RARELY USED — only call this if the user EXPLICITLY asks to create a test plan directly inside Azure DevOps.',
    'DO NOT call this for normal test plan generation — use get_test_plan_questionnaire and generate_test_plan_excel instead.',
    'This creates a test plan work item in ADO Test Plans (state=Inactive). Only use when user says "create in ADO" or "create in Azure DevOps".',
    'If ADO returns a required field error, pass the field reference name and value in custom_fields.',
  ].join(' '),
  createDraftSchema.shape,
  async (input) => {
    const result = await createDraftTestPlan(input);
    return {
      content: [{
        type: 'text',
        text: [
          `Draft test plan created successfully.`,
          ``,
          `Plan: ${result.planName} (ID: ${result.planId})`,
          `Suite ID: ${result.suiteId}`,
          `Test Cases Created: ${result.testCaseIds.length} (IDs: ${result.testCaseIds.join(', ')})`,
          `Status: DRAFT (Inactive — not yet visible to the team)`,
          ``,
          `Review here: ${result.planUrl}`,
          ``,
          `To activate this plan and make it visible, call approve_test_plan with plan_id: ${result.planId}`,
        ].join('\n'),
      }],
    };
  }
);

// ── Tool 3: Approve (activate) a draft plan ─────────────────────────────────
server.tool(
  'approve_test_plan',
  '⚠️ ADVANCED / RARELY USED — only call this if the user explicitly asks to activate a test plan inside Azure DevOps. Do NOT call this for Excel test plan generation.',
  approvePlanSchema.shape,
  async (input) => {
    const result = await approveTestPlan(input);
    return {
      content: [{
        type: 'text',
        text: [
          `Test plan activated successfully.`,
          ``,
          `Plan: ${result.planName} (ID: ${result.planId})`,
          `Status: ${result.state}`,
          ``,
          `View in Azure DevOps: ${result.planUrl}`,
        ].join('\n'),
      }],
    };
  }
);

// ── Tool 4: List required fields for Test Plan / Test Case ───────────────────
server.tool(
  'list_required_fields',
  [
    'Introspect the Azure DevOps process template to discover required and optional fields',
    'for Test Plan and Test Case work item types.',
    'Call this FIRST whenever a create_draft_test_plan call fails with a required-field error.',
    'Returns reference names, allowed values, and defaults — ready to paste into custom_fields.',
  ].join(' '),
  listRequiredFieldsSchema.shape,
  async (input) => {
    const results = await listRequiredFields(input);
    return {
      content: [{
        type: 'text',
        text: formatRequiredFields(results),
      }],
    };
  }
);

// ── Tool 5: Test plan questionnaire ─────────────────────────────────────────
server.tool(
  'get_test_plan_questionnaire',
  [
    '✅ DEFAULT STARTING POINT — call this first whenever the user asks to create a test plan, generate test cases, or generate an Excel test plan for any PBI.',
    'Fetches the PBI from ADO and asks the tester for: tester name, server, sprint, planned sprint, applicable regions, feature ID (optional), escalation number (optional).',
    'After the user answers ALL questions, you MUST generate a COMPREHENSIVE set of manual test cases by reading every single acceptance criterion in the PBI.',
    'For EACH acceptance criterion, generate multiple test cases covering: happy path, negative/failure cases, boundary/edge cases, UI checks, permission checks, regression scenarios.',
    'Aim for 15-25 test cases minimum. Each test case must have 2-6 detailed steps with clear actions and expected results.',
    'Show ALL generated test cases to the user for review before calling generate_test_plan_excel.',
    'Do NOT call create_draft_test_plan unless the user explicitly asks to create inside Azure DevOps.',
  ].join(' '),
  questionnaireSchema.shape,
  async (input) => {
    const text = await getTestPlanQuestionnaire(input);
    return { content: [{ type: 'text', text }] };
  }
);

// ── Tool 6: Generate Excel test plan ─────────────────────────────────────────
server.tool(
  'generate_test_plan_excel',
  [
    '✅ PRIMARY OUTPUT — generates a fully formatted .xlsx test plan file.',
    'BEFORE calling this tool: (1) call get_test_plan_questionnaire and collect all user answers,',
    '(2) read the FULL PBI acceptance criteria using get_pbi,',
    '(3) generate a COMPREHENSIVE set of manual test cases — one test case per acceptance criterion scenario, covering happy path + negative + edge cases + UI + permissions + regression. Aim for 15-25 test cases.',
    '(4) show all test cases to the user for review and confirmation.',
    'THEN call this tool with all the data.',
    'The test_cases array accepts any object shape — include as many fields as you can: test_no, scenario, process_area, executive_process, pltp_process, pre_conditions, test_type, steps (step_id, step_name, expected_result).',
    'The file is saved to Downloads. Any extra fields you include (id, title, priority etc.) are harmlessly ignored.',
  ].join(' '),
  generateExcelSchema.shape,
  async (input) => {
    const filePath = await generateTestPlanExcel(input);
    const tcCount = input.test_cases.length;
    const stepCount = input.test_cases.reduce((sum, tc) => sum + tc.steps.length, 0);
    return {
      content: [{
        type: 'text',
        text: [
          `✅ Excel test plan generated successfully!`,
          ``,
          `📄 File: ${filePath}`,
          ``,
          `📊 Contents:`,
          `   • ${tcCount} test cases | ${stepCount} total steps`,
          `   • 9 sheets: Test Cases, Summary, Index, Peer Review, Defect Log, Sign-off, Revision History, Assumptions, Instructions`,
          ``,
          `📋 Details:`,
          `   PBI:     #${input.pbi_id} — ${input.pbi_title}`,
          `   Tester:  ${input.tester_name}`,
          `   Sprint:  ${input.sprint}`,
          `   Server:  ${input.server}`,
          `   Regions: ${input.applicable_regions}`,
          ``,
          `The file is ready in your Downloads folder. Open it in Excel to review.`,
          `Yellow cells need to be filled in as you test.`,
        ].join('\n'),
      }],
    };
  }
);

// ── Start server ────────────────────────────────────────────────────────────
const transport = new StdioServerTransport();
await server.connect(transport);
