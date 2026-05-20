import { z } from 'zod';
import { getWitClient, getProject, getOrg } from '../azdo/client.js';

export const getWorkItemSchema = z.object({
  id: z.number().int().positive().describe('Any work item ID — PBI, Task, Bug, etc.'),
});

export const getPbiChildrenSchema = z.object({
  pbi_id: z.number().int().positive().describe('The PBI ID to fetch children for'),
  types: z.array(z.string()).optional().describe(
    'Filter by work item type, e.g. ["Task"]. Leave empty to get all children.'
  ),
});

const FIELDS = [
  'System.Id',
  'System.Title',
  'System.WorkItemType',
  'System.State',
  'System.AssignedTo',
  'System.IterationPath',
  'System.AreaPath',
  'System.Description',
  'System.Tags',
  'System.Parent',
  'Microsoft.VSTS.Common.Priority',
  'Microsoft.VSTS.Common.Activity',
  'Microsoft.VSTS.Scheduling.StoryPoints',
  'Microsoft.VSTS.Scheduling.OriginalEstimate',
  'Microsoft.VSTS.Scheduling.RemainingWork',
  'Microsoft.VSTS.Scheduling.CompletedWork',
  'Microsoft.VSTS.Common.AcceptanceCriteria',
];

function stripHtml(html: string | null | undefined): string {
  if (!html) return '';
  return html
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n').replace(/<li>/gi, '- ')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
}

function formatItem(wi: Awaited<ReturnType<typeof fetchWorkItem>>) {
  const lines = [
    `#${wi.id} [${wi.type}] ${wi.title}`,
    `State: ${wi.state} | Priority: ${wi.priority} | Assigned: ${wi.assignedTo}`,
    `Iteration: ${wi.iterationPath}`,
  ];
  if (wi.storyPoints) lines.push(`Story Points: ${wi.storyPoints}`);
  if (wi.originalEstimate) lines.push(`Estimate: ${wi.originalEstimate}h`);
  if (wi.remainingWork !== null && wi.remainingWork !== undefined)
    lines.push(`Remaining: ${wi.remainingWork}h`);
  if (wi.completedWork) lines.push(`Completed: ${wi.completedWork}h`);
  if (wi.tags) lines.push(`Tags: ${wi.tags}`);
  if (wi.description) lines.push(`\nDescription:\n${wi.description}`);
  if (wi.acceptanceCriteria) lines.push(`\nAcceptance Criteria:\n${wi.acceptanceCriteria}`);
  lines.push(`\nURL: ${wi.url}`);
  return lines.join('\n');
}

async function fetchWorkItem(id: number) {
  const witClient = await getWitClient();
  const project = getProject();
  const org = getOrg();

  const wi = await witClient.getWorkItem(id, FIELDS, undefined, undefined, project);
  if (!wi?.fields) throw new Error(`Work item #${id} not found.`);

  const f = wi.fields;
  const assignedTo = f['System.AssignedTo'];
  const assignedName = typeof assignedTo === 'object'
    ? (assignedTo as any)?.displayName ?? 'Unassigned'
    : assignedTo ?? 'Unassigned';

  return {
    id,
    type: f['System.WorkItemType'] ?? '',
    title: f['System.Title'] ?? '',
    state: f['System.State'] ?? '',
    assignedTo: assignedName,
    priority: f['Microsoft.VSTS.Common.Priority'] ?? '',
    activity: f['Microsoft.VSTS.Common.Activity'] ?? '',
    storyPoints: f['Microsoft.VSTS.Scheduling.StoryPoints'] ?? null,
    originalEstimate: f['Microsoft.VSTS.Scheduling.OriginalEstimate'] ?? null,
    remainingWork: f['Microsoft.VSTS.Scheduling.RemainingWork'] ?? null,
    completedWork: f['Microsoft.VSTS.Scheduling.CompletedWork'] ?? null,
    iterationPath: f['System.IterationPath'] ?? '',
    tags: f['System.Tags'] ?? '',
    parentId: f['System.Parent'] ?? null,
    description: stripHtml(f['System.Description']),
    acceptanceCriteria: stripHtml(f['Microsoft.VSTS.Common.AcceptanceCriteria']),
    url: `https://${org}/${project}/_workitems/edit/${id}`,
  };
}

export async function getWorkItem(input: { id: number }) {
  const item = await fetchWorkItem(input.id);
  return { item, formatted: formatItem(item) };
}

export async function getPbiChildren(input: { pbi_id: number; types?: string[] }) {
  const witClient = await getWitClient();
  const project = getProject();

  const pbi = await witClient.getWorkItem(
    input.pbi_id,
    ['System.Title', 'System.State', 'System.WorkItemType'],
    undefined,
    4, // expand relations
    project
  );

  if (!pbi) throw new Error(`PBI #${input.pbi_id} not found.`);

  const childRelations = (pbi.relations ?? []).filter(
    r => r.rel === 'System.LinkTypes.Hierarchy-Forward'
  );

  if (childRelations.length === 0) {
    return {
      pbiId: input.pbi_id,
      pbiTitle: pbi.fields?.['System.Title'] ?? '',
      children: [],
      formatted: `PBI #${input.pbi_id} has no child tasks yet.`,
    };
  }

  const childIds = childRelations
    .map(r => {
      const parts = r.url?.split('/');
      return parts ? parseInt(parts[parts.length - 1], 10) : NaN;
    })
    .filter(id => !isNaN(id));

  const children = await witClient.getWorkItems(
    childIds, FIELDS, undefined, undefined, undefined, project
  );

  const org = getOrg();
  const assignedName = (f: Record<string, any>) => {
    const a = f['System.AssignedTo'];
    return typeof a === 'object' ? a?.displayName ?? 'Unassigned' : a ?? 'Unassigned';
  };

  const mapped = children
    .map(wi => ({
      id: wi.id!,
      type: wi.fields?.['System.WorkItemType'] ?? '',
      title: wi.fields?.['System.Title'] ?? '',
      state: wi.fields?.['System.State'] ?? '',
      assignedTo: assignedName(wi.fields ?? {}),
      activity: wi.fields?.['Microsoft.VSTS.Common.Activity'] ?? '',
      priority: wi.fields?.['Microsoft.VSTS.Common.Priority'] ?? '',
      originalEstimate: wi.fields?.['Microsoft.VSTS.Scheduling.OriginalEstimate'] ?? null,
      remainingWork: wi.fields?.['Microsoft.VSTS.Scheduling.RemainingWork'] ?? null,
      completedWork: wi.fields?.['Microsoft.VSTS.Scheduling.CompletedWork'] ?? null,
      url: `https://${org}/${project}/_workitems/edit/${wi.id}`,
    }))
    .filter(c => !input.types?.length || input.types.includes(c.type));

  const pbiTitle = pbi.fields?.['System.Title'] ?? '';
  const lines = [
    `PBI #${input.pbi_id}: ${pbiTitle}`,
    `Found ${mapped.length} child item(s):\n`,
  ];
  for (const c of mapped) {
    const est = c.originalEstimate ? ` | Est: ${c.originalEstimate}h` : '';
    const rem = c.remainingWork != null ? ` | Rem: ${c.remainingWork}h` : '';
    lines.push(`  #${c.id} [${c.activity || c.type}] ${c.title}`);
    lines.push(`  State: ${c.state} | Assigned: ${c.assignedTo}${est}${rem}`);
    lines.push(`  ${c.url}`);
    lines.push('');
  }

  return {
    pbiId: input.pbi_id,
    pbiTitle,
    children: mapped,
    formatted: lines.join('\n'),
  };
}
