import { z } from 'zod';
import { getWitClient, getProject, getOrg } from '../azdo/client.js';

export const updateItemSchema = z.object({
  work_item_id: z.number().int().positive().describe('The work item ID to update'),
  state: z.string().optional().describe(
    'New state, e.g. "Active", "In Progress", "Resolved", "Done", "Closed"'
  ),
  assigned_to: z.string().optional().describe(
    'Reassign to this person (email or display name). Use empty string "" to unassign.'
  ),
  remaining_work_hours: z.number().min(0).optional().describe('Update remaining work hours'),
  original_estimate_hours: z.number().positive().optional().describe('Update original estimate hours'),
  story_points: z.number().positive().optional().describe('Update story points (on PBIs)'),
  title: z.string().optional().describe('Update the title'),
  description: z.string().optional().describe('Update the description'),
  priority: z.number().int().min(1).max(4).optional().describe('Update priority: 1=Critical, 2=High, 3=Medium, 4=Low'),
  tags: z.string().optional().describe('Comma-separated tags to set, e.g. "frontend, urgent"'),
  custom_fields: z.record(z.string(), z.union([z.string(), z.number()])).optional().describe(
    'Any other fields to update by reference name'
  ),
});

export type UpdateItemInput = z.infer<typeof updateItemSchema>;

export async function updateWorkItem(input: UpdateItemInput) {
  const witClient = await getWitClient();
  const project = getProject();
  const org = getOrg();

  const patchDoc: Array<{ op: string; path: string; value: unknown }> = [];

  const fieldMap: Record<string, unknown> = {};

  if (input.title !== undefined)
    fieldMap['System.Title'] = input.title;
  if (input.state !== undefined)
    fieldMap['System.State'] = input.state;
  if (input.assigned_to !== undefined)
    fieldMap['System.AssignedTo'] = input.assigned_to;
  if (input.remaining_work_hours !== undefined)
    fieldMap['Microsoft.VSTS.Scheduling.RemainingWork'] = input.remaining_work_hours;
  if (input.original_estimate_hours !== undefined)
    fieldMap['Microsoft.VSTS.Scheduling.OriginalEstimate'] = input.original_estimate_hours;
  if (input.story_points !== undefined)
    fieldMap['Microsoft.VSTS.Scheduling.StoryPoints'] = input.story_points;
  if (input.description !== undefined)
    fieldMap['System.Description'] = input.description;
  if (input.priority !== undefined)
    fieldMap['Microsoft.VSTS.Common.Priority'] = input.priority;
  if (input.tags !== undefined)
    fieldMap['System.Tags'] = input.tags;

  if (input.custom_fields) {
    Object.assign(fieldMap, input.custom_fields);
  }

  if (Object.keys(fieldMap).length === 0) {
    throw new Error('No fields to update — provide at least one field to change.');
  }

  for (const [key, value] of Object.entries(fieldMap)) {
    patchDoc.push({ op: 'add', path: `/fields/${key}`, value });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updated = await witClient.updateWorkItem(null as any, patchDoc, input.work_item_id, project);

  const updatedFields = Object.keys(fieldMap)
    .map(k => k.split('.').pop())
    .join(', ');

  return {
    id: input.work_item_id,
    updatedFields,
    title: updated.fields?.['System.Title'] ?? '',
    state: updated.fields?.['System.State'] ?? '',
    url: `https://${org}/${project}/_workitems/edit/${input.work_item_id}`,
  };
}
