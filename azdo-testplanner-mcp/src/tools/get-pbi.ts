import { z } from 'zod';
import { getWorkItemClient, getProject } from '../azdo/client.js';

export const getPbiSchema = z.object({
  pbi_id: z.number().int().positive().describe('The Azure DevOps PBI (Product Backlog Item) ID number'),
});

export type GetPbiInput = z.infer<typeof getPbiSchema>;

export interface PbiData {
  id: number;
  title: string;
  description: string;
  acceptanceCriteria: string;
  state: string;
  tags: string;
  areaPath: string;
  iterationPath: string;
  url: string;
}

const FIELDS = [
  'System.Id',
  'System.Title',
  'System.Description',
  'Microsoft.VSTS.Common.AcceptanceCriteria',
  'System.State',
  'System.Tags',
  'System.AreaPath',
  'System.IterationPath',
];

function stripHtml(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

export async function getPbi(input: GetPbiInput): Promise<PbiData> {
  const client = await getWorkItemClient();
  const project = getProject();

  const workItem = await client.getWorkItem(input.pbi_id, FIELDS, undefined, undefined, project);

  if (!workItem || !workItem.fields) {
    throw new Error(`PBI #${input.pbi_id} not found in project "${project}".`);
  }

  const f = workItem.fields;
  const type: string = f['System.WorkItemType'] ?? '';
  if (type && !['Product Backlog Item', 'User Story', 'Feature', 'Bug'].includes(type)) {
    throw new Error(`Work item #${input.pbi_id} is a "${type}", not a PBI/User Story.`);
  }

  return {
    id: input.pbi_id,
    title: f['System.Title'] ?? '',
    description: stripHtml(f['System.Description']),
    acceptanceCriteria: stripHtml(f['Microsoft.VSTS.Common.AcceptanceCriteria']),
    state: f['System.State'] ?? '',
    tags: f['System.Tags'] ?? '',
    areaPath: f['System.AreaPath'] ?? '',
    iterationPath: f['System.IterationPath'] ?? '',
    url: `https://${process.env.ADO_ORG}/${process.env.ADO_PROJECT}/_workitems/edit/${input.pbi_id}`,
  };
}

export function formatPbiForPrompt(pbi: PbiData): string {
  return `
## PBI #${pbi.id}: ${pbi.title}

**State:** ${pbi.state}
**Area:** ${pbi.areaPath}
**Iteration:** ${pbi.iterationPath}
${pbi.tags ? `**Tags:** ${pbi.tags}` : ''}

### Description
${pbi.description || '(no description provided)'}

### Acceptance Criteria
${pbi.acceptanceCriteria || '(no acceptance criteria provided)'}
`.trim();
}
