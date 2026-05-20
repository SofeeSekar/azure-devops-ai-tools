import { z } from 'zod';
import { getWitClient, getProject } from '../azdo/client.js';

export const getMyItemsSchema = z.object({
  filter: z.enum(['current', 'past_month', 'all_open']).default('current').describe(
    'current = active sprint items assigned to me | past_month = items I touched in last 30 days | all_open = all open items assigned to me'
  ),
  types: z.array(z.string()).optional().describe(
    'Work item types to include. Defaults to PBIs, User Stories, Bugs and Tasks.'
  ),
});

export type GetMyItemsInput = z.infer<typeof getMyItemsSchema>;

const DETAIL_FIELDS = [
  'System.Id',
  'System.Title',
  'System.WorkItemType',
  'System.State',
  'System.IterationPath',
  'System.AreaPath',
  'System.AssignedTo',
  'System.Tags',
  'Microsoft.VSTS.Scheduling.StoryPoints',
  'Microsoft.VSTS.Scheduling.RemainingWork',
  'Microsoft.VSTS.Scheduling.OriginalEstimate',
  'Microsoft.VSTS.Common.Priority',
  'System.Parent',
];

export async function getMyItems(input: GetMyItemsInput) {
  const witClient = await getWitClient();
  const project = getProject();

  const types = input.types ?? [
    'Product Backlog Item', 'User Story', 'Bug', 'Task', 'Feature'
  ];
  const typeList = types.map(t => `'${t}'`).join(', ');

  let whereClause = '';
  if (input.filter === 'current') {
    whereClause = `[System.AssignedTo] = @Me
      AND [System.State] NOT IN ('Done', 'Removed', 'Closed')
      AND [System.IterationPath] = @currentIteration('[${project}]\\<token>')`;
  } else if (input.filter === 'past_month') {
    whereClause = `[System.AssignedTo] = @Me
      AND [System.ChangedDate] >= @Today - 30`;
  } else {
    whereClause = `[System.AssignedTo] = @Me
      AND [System.State] NOT IN ('Done', 'Removed', 'Closed')`;
  }

  const wiql = {
    query: `
      SELECT [System.Id], [System.Title], [System.State], [System.WorkItemType]
      FROM WorkItems
      WHERE [System.TeamProject] = '${project}'
      AND [System.WorkItemType] IN (${typeList})
      AND ${whereClause}
      ORDER BY [Microsoft.VSTS.Common.Priority] ASC, [System.ChangedDate] DESC
    `,
  };

  const result = await witClient.queryByWiql(wiql, { project });
  const ids = (result.workItems ?? []).map(w => w.id!).filter(Boolean).slice(0, 50);

  if (ids.length === 0) return [];

  const items = await witClient.getWorkItems(ids, DETAIL_FIELDS, undefined, undefined, undefined, project);

  return items.map(wi => {
    const f = wi.fields ?? {};
    return {
      id: wi.id!,
      type: f['System.WorkItemType'] ?? '',
      title: f['System.Title'] ?? '',
      state: f['System.State'] ?? '',
      priority: f['Microsoft.VSTS.Common.Priority'] ?? '',
      storyPoints: f['Microsoft.VSTS.Scheduling.StoryPoints'] ?? null,
      remainingWork: f['Microsoft.VSTS.Scheduling.RemainingWork'] ?? null,
      originalEstimate: f['Microsoft.VSTS.Scheduling.OriginalEstimate'] ?? null,
      iterationPath: f['System.IterationPath'] ?? '',
      tags: f['System.Tags'] ?? '',
      parentId: f['System.Parent'] ?? null,
      url: `https://${process.env.ADO_ORG}/${process.env.ADO_PROJECT}/_workitems/edit/${wi.id}`,
    };
  });
}

export function formatMyItems(items: Awaited<ReturnType<typeof getMyItems>>): string {
  if (items.length === 0) return 'No items found for the selected filter.';

  const lines: string[] = [`Found ${items.length} item(s):\n`];
  for (const item of items) {
    const pts = item.storyPoints ? ` | ${item.storyPoints}pts` : '';
    const rem = item.remainingWork ? ` | ${item.remainingWork}h remaining` : '';
    lines.push(`#${item.id} [${item.type}] ${item.title}`);
    lines.push(`  State: ${item.state} | Priority: ${item.priority}${pts}${rem}`);
    lines.push(`  Iteration: ${item.iterationPath}`);
    lines.push(`  ${item.url}`);
    lines.push('');
  }
  return lines.join('\n');
}
