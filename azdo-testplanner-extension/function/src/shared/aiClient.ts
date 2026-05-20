import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export interface GeneratedTestCase {
  title: string;
  priority: number;
  steps: Array<{ action: string; expected: string }>;
}

const SYSTEM_PROMPT = `You are a senior QA engineer. When given a Product Backlog Item (PBI),
you generate comprehensive, structured test cases covering:
- All acceptance criteria (one or more test cases per criterion)
- Happy path / positive scenarios
- Negative scenarios and edge cases
- Boundary conditions where relevant

Always return a valid JSON array only — no explanation text, no markdown, just the JSON.

Each test case must follow this exact structure:
{
  "title": "Clear, specific test case title",
  "priority": 1,
  "steps": [
    { "action": "Exact action to perform", "expected": "Expected outcome" }
  ]
}

Priority values: 1=Critical, 2=High, 3=Medium, 4=Low
Generate between 5 and 12 test cases. Be specific and actionable.`;

export async function generateTestCases(pbi: {
  title: string;
  description: string;
  acceptanceCriteria: string;
}): Promise<GeneratedTestCase[]> {
  const userContent = `
## PBI Title
${pbi.title}

## Description
${pbi.description || '(no description)'}

## Acceptance Criteria
${pbi.acceptanceCriteria || '(no acceptance criteria — infer from title and description)'}

Generate test cases for this PBI now.`.trim();

  const message = await client.messages.create({
    model: 'claude-opus-4-5',
    max_tokens: 4096,
    messages: [{ role: 'user', content: userContent }],
    system: SYSTEM_PROMPT,
  });

  const raw = message.content.find(b => b.type === 'text')?.text ?? '[]';

  // Strip any accidental markdown fences
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();

  let parsed: GeneratedTestCase[];
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error(`AI returned invalid JSON. Raw response: ${raw.slice(0, 300)}`);
  }

  if (!Array.isArray(parsed)) throw new Error('AI response was not a JSON array.');
  return parsed;
}
