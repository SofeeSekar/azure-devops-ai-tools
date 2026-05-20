import { z } from 'zod';
import ExcelJS from 'exceljs';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs';
import { fileURLToPath } from 'url';

// ── Template path ─────────────────────────────────────────────────────────────
// Place your TestPlanTemplate.xlsx in the template/ folder of this project.
// See template/README.md for the expected sheet and column structure.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = path.resolve(__dirname, '../../template/TestPlanTemplate.xlsx');

// ── Schema ────────────────────────────────────────────────────────────────────

// Loose schema — accepts any shape Copilot produces, we extract what we need in code
export const testCaseSchema = z.record(z.any()).describe(
  'A test case object. Required keys: test_no (number), scenario (string), process_area (string), ' +
  'executive_process (string), pltp_process (string), steps (array of {step_id, step_name, expected_result}). ' +
  'Optional: pre_conditions, test_type, browser_os, application, permissions, pre_post_deployment, ' +
  'test_data, additional_notes, feature_id, peer_review, automation, test_method. ' +
  'Any extra fields (id, title, priority etc.) are silently ignored.'
);

export const generateExcelSchema = z.object({
  pbi_id: z.number().int().positive().describe('The PBI ID number'),
  pbi_title: z.string().describe('Full PBI title — used as the test plan title in cell C9'),
  tester_name: z.string().describe('Tester name — goes in cell C11'),
  server: z.string().describe('Server / environment, e.g. "Team1" — goes in cell C5'),
  sprint: z.string().describe('Sprint, e.g. "Sprint 5" — goes in cell C7'),
  escalation_no: z.string().optional().describe('Escalation number (optional) — goes in cell F7'),
  feature_id: z.string().optional().describe('Feature ID (optional) — used in each test case row'),
  executive_process: z.string().optional().describe('Default process area for all test cases e.g. "Authentication"'),
  pltp_process: z.string().optional().describe('Default test path for all test cases e.g. "Feature->SubFeature->Component"'),
  applicable_regions: z.enum([
    'All Regions', 'England', 'Wales', 'Scotland', 'Northern Ireland',
  ]).default('All Regions').describe('Applicable regions for testing'),
  planned_sprint: z.string().optional().describe(
    'Planned sprint for test execution, e.g. "Sprint 5" (column AG).'
  ),
  test_cases: z.array(testCaseSchema).min(1).describe('AI-generated test cases'),
  output_dir: z.string().optional().describe(
    'Directory to save the output file. Defaults to user Downloads folder.'
  ),
});

export type GenerateExcelInput = z.infer<typeof generateExcelSchema>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type TestCaseInput = Record<string, any>;

// ── Column mapping (Test Cases sheet) ────────────────────────────────────────
// Columns A=1 … AO=41 — adjust these to match your template's column layout
const COL = {
  A:   1,  // (spacer)
  B:   2,  // Test No / Action
  C:   3,  // Feature ID
  D:   4,  // PBI ID
  E:   5,  // Process Area / Description
  F:   6,  // Peer Review Test?
  G:   7,  // Peer Rev Test Status
  H:   8,  // AI Gen Test
  I:   9,  // Automation
  J:  10,  // Azure Test ID
  K:  11,  // Testim Test Case URL
  L:  12,  // Testim / Selenium Test ID
  M:  13,  // Testing Method
  N:  14,  // Executive Process
  O:  15,  // PLTP Process
  P:  16,  // Pre Conditions
  Q:  17,  // Test Case / Scenario
  R:  18,  // Test Step ID
  S:  19,  // Test Step Name
  T:  20,  // Expected Result
  U:  21,  // Acceptance Criteria
  V:  22,  // Browser / OS
  W:  23,  // Application
  X:  24,  // Permissions
  Y:  25,  // Pre / Post Deployment
  Z:  26,  // Resolution
  AA: 27,  // Test Type
  AB: 28,  // Test Data
  AC: 29,  // Stage 1 Test Case Run Status
  AD: 30,  // Bug No(s)
  AE: 31,  // Bug Status
  AF: 32,  // Date (Latest Run)
  AG: 33,  // Planned Sprint
  AH: 34,  // Applicable Regions
  AI: 35,  // Additional Notes
  AO: 41,  // Helper formula column
};

// ── Main export ───────────────────────────────────────────────────────────────

export async function generateTestPlanExcel(input: GenerateExcelInput): Promise<string> {
  if (!fs.existsSync(TEMPLATE_PATH)) {
    throw new Error(
      `Template file not found at: ${TEMPLATE_PATH}\n` +
      `Please place TestPlanTemplate.xlsx in the template/ folder of the MCP project.\n` +
      `See template/README.md for the expected sheet and column structure.`
    );
  }

  // Load the original template — preserves all sheets, styles, formulas, dropdowns
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(TEMPLATE_PATH);

  const ws = wb.getWorksheet('Test Cases');
  if (!ws) throw new Error('Could not find "Test Cases" sheet in the template.');

  // Strip unsupported conditional formatting from all sheets to avoid save errors
  wb.eachSheet(sheet => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (sheet as any).conditionalFormattings = [];
  });

  // ── 1. Fill metadata cells ─────────────────────────────────────────────────
  ws.getCell('C5').value = input.server;
  ws.getCell('C7').value = input.sprint;
  ws.getCell('F7').value = input.escalation_no ?? '';
  ws.getCell('C9').value = input.pbi_title;
  ws.getCell('C11').value = input.tester_name;

  // ── 2. Clear existing test case rows (14–62) ──────────────────────────────
  const DATA_START = 14;
  const DATA_END   = 62;
  const CLEAR_COLS = [
    COL.B, COL.C, COL.D, COL.E, COL.F, COL.G, COL.H, COL.I,
    COL.J, COL.K, COL.L, COL.M, COL.N, COL.O, COL.P, COL.Q,
    COL.R, COL.S, COL.T, COL.U, COL.V, COL.W, COL.X, COL.Y,
    COL.Z, COL.AA, COL.AB, COL.AC, COL.AD, COL.AE, COL.AF,
    COL.AG, COL.AH, COL.AI, COL.AO,
  ];

  for (let r = DATA_START; r <= DATA_END; r++) {
    for (const c of CLEAR_COLS) {
      ws.getCell(r, c).value = null;
    }
  }

  // ── 3. Write test case rows ───────────────────────────────────────────────
  let rowNum = DATA_START;

  for (let tcIdx = 0; tcIdx < input.test_cases.length; tcIdx++) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tc: Record<string, any> = input.test_cases[tcIdx];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const steps: Record<string, any>[] = Array.isArray(tc.steps) ? tc.steps : [];
    if (steps.length === 0) continue;

    const scenario: string = tc.scenario ?? tc.title ?? tc.description ?? '';
    const testNo: number = typeof tc.test_no === 'number' ? tc.test_no : tcIdx + 1;

    steps.forEach((step, stepIdx) => {
      if (rowNum > DATA_END) return;

      if (stepIdx === 0) {
        ws.getCell(rowNum, COL.B).value = testNo;
        ws.getCell(rowNum, COL.C).value = tc.feature_id ?? input.feature_id ?? '';
        ws.getCell(rowNum, COL.D).value = input.pbi_id;
        ws.getCell(rowNum, COL.E).value = tc.process_area ?? input.pltp_process ?? '';
        ws.getCell(rowNum, COL.F).value = tc.peer_review ?? 'No';
        ws.getCell(rowNum, COL.G).value = 'Not Started';
        ws.getCell(rowNum, COL.H).value = 'Yes';
        ws.getCell(rowNum, COL.I).value = tc.automation ?? 'Manual Only';
        ws.getCell(rowNum, COL.M).value = tc.test_method ?? 'Manual';
        ws.getCell(rowNum, COL.N).value = tc.executive_process ?? input.executive_process ?? '';
        ws.getCell(rowNum, COL.O).value = tc.pltp_process ?? input.pltp_process ?? '';
        ws.getCell(rowNum, COL.P).value = tc.pre_conditions ?? tc.preconditions ?? '';
        ws.getCell(rowNum, COL.Q).value = scenario;
        ws.getCell(rowNum, COL.V).value = tc.browser_os ?? tc.browser ?? 'Chrome';
        ws.getCell(rowNum, COL.W).value = tc.application ?? 'Web';
        ws.getCell(rowNum, COL.X).value = tc.permissions ?? 'Admin';
        ws.getCell(rowNum, COL.Y).value = tc.pre_post_deployment ?? 'Post Deployment';
        ws.getCell(rowNum, COL.Z).value = tc.resolution ?? '1920x1080';
        ws.getCell(rowNum, COL.AA).value = tc.test_type ?? 'Functional';
        ws.getCell(rowNum, COL.AB).value = tc.test_data ?? 'Create';
        ws.getCell(rowNum, COL.AC).value = 'Not Started';
        if (input.planned_sprint) ws.getCell(rowNum, COL.AG).value = input.planned_sprint;
        ws.getCell(rowNum, COL.AH).value = input.applicable_regions;
        ws.getCell(rowNum, COL.AI).value = tc.additional_notes ?? tc.notes ?? '';
        ws.getCell(rowNum, COL.AO).value = {
          formula: `=IF(Q${rowNum}="","",IF(OR(X${rowNum}="Admin",X${rowNum}="Other Role Permission Added",X${rowNum}="Other Role Permission Removed"),"Yes","No"))`,
        } as ExcelJS.CellFormulaValue;
      }

      const stepId = step.step_id ?? step.stepId ?? step.id ?? (stepIdx + 1);
      const stepName = step.step_name ?? step.stepName ?? step.action ?? step.name ?? '';
      const expected = step.expected_result ?? step.expectedResult ?? step.expected ?? '';
      const ac = step.acceptance_criteria ?? step.acceptanceCriteria ?? '';

      ws.getCell(rowNum, COL.R).value = stepId;
      ws.getCell(rowNum, COL.S).value = stepName;
      ws.getCell(rowNum, COL.T).value = expected;
      ws.getCell(rowNum, COL.U).value = ac;

      rowNum++;
    });
  }

  // ── 4. Save to output directory ───────────────────────────────────────────
  const outDir = input.output_dir ?? path.join(os.homedir(), 'Downloads');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const safeName = input.pbi_title
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);

  const filename = `Test Plan ${input.pbi_id} - ${safeName}.xlsx`;
  const outPath = path.join(outDir, filename);

  await wb.xlsx.writeFile(outPath);
  return outPath;
}
