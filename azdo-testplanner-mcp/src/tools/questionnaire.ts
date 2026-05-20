import { z } from 'zod';
import { getPbi } from './get-pbi.js';

export const questionnaireSchema = z.object({
  pbi_id: z.number().int().positive().describe('The PBI ID to generate a test plan for'),
});

export type QuestionnaireInput = z.infer<typeof questionnaireSchema>;

export async function getTestPlanQuestionnaire(input: QuestionnaireInput): Promise<string> {
  const pbi = await getPbi(input);

  return [
    `## PBI #${pbi.id}: ${pbi.title}`,
    ``,
    `I've fetched the PBI. Before generating the Excel test plan, I need a few details from you.`,
    `Please answer the following questions:`,
    ``,
    `**1. Tester Name**`,
    `   Who is the tester? (your full name as it should appear on the plan)`,
    ``,
    `**2. Server / Environment**`,
    `   Which server will testing be done on? e.g. Team1, Team2, UAT, Staging`,
    ``,
    `**3. Sprint**`,
    `   Which sprint? e.g. Sprint 5, v2026.5`,
    ``,
    `**4. Planned Sprint** *(optional — sprint identifier for tracking)*`,
    `   e.g. Sprint 5, 26.05`,
    ``,
    `**5. Process Area**`,
    `   Which process area or module does this PBI belong to? e.g. Authentication, Dashboard, Reports`,
    ``,
    `**6. Test Path**`,
    `   Full feature path for categorisation, e.g. "Feature->SubFeature->Component"`,
    ``,
    `**7. Applicable Regions**`,
    `   Choose one: All Regions / England / Wales / Scotland / Northern Ireland`,
    ``,
    `**8. Application**`,
    `   Choose one: Web / Mobile / API / Desktop / Other - Specify`,
    ``,
    `**9. Escalation Number** *(optional)*`,
    `   Any escalation / support ticket number? Leave blank if none.`,
    ``,
    `**10. Feature ID** *(optional)*`,
    `   Any feature reference ID? Leave blank if none.`,
    ``,
    `---`,
    `Once you answer these, I will generate a **comprehensive** set of manual test cases by going through`,
    `every acceptance criterion in detail. For each AC point I will create multiple test cases covering:`,
    `happy path, negative/failure cases, boundary/edge cases, UI checks, permission checks, and regression.`,
    `I will aim for **15–25 test cases** minimum before creating the Excel file.`,
    ``,
    `**PBI Description:**`,
    `${pbi.description || '(none provided)'}`,
    ``,
    `**PBI Acceptance Criteria:**`,
    `${pbi.acceptanceCriteria || '(none provided)'}`,
  ].join('\n');
}
