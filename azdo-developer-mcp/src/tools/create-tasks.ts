import { z } from 'zod';
import { getWitClient, getProject, getOrg } from '../azdo/client.js';

export const taskSchema = z.object({
  title: z.string().describe('Task title, e.g. "Implement PDF export service"'),
  description: z.string().optional().describe('Detailed description of the task'),
  activity: z.enum([
    'Development',
    'Testing',
    'Design',
    'Documentation',
    'Deployment',
    'Requirements',
    'Code Review',
    'Other',
  ]).default('Development').describe('Type of work activity'),
  original_estimate_hours: z.number().positive().optional().describe('Estimated hours to complete'),
  remaining_work_hours: z.number().positive().optional().describe('Remaining hours (defaults to original estimate if not set)'),
  assigned_to: z.string().optional().describe('Email or display name to assign to. Leave blank to leave unassigned.'),
  priority: z.number().int().min(1).max(4).default(2).describe('Priority: 1=Critical, 2=High, 3=Medium, 4=Low'),
});

export const createTasksSchema = z.object({
  pbi_id: z.number().int().positive().describe(
    'The parent PBI ID. Area path, iteration path and board placement are automatically inherited from this PBI.'
  ),
  tasks: z.array(taskSchema).min(1).describe('List of tasks to create as children of the PBI'),
  custom_fields: z.record(z.string(), z.union([z.string(), z.number()])).optional().describe(
    'Any custom required fields specific to your ADO process, e.g. {"Custom.ExecutiveProcess": "Default"}'
  ),
});

export type CreateTasksInput = z.infer<typeof createTasksSchema>;

export interface CreatedTask {
  id: number;
  title: string;
  activity: string;
  estimateHours: number | null;
  areaPath: string;
  iterationPath: string;
  url: string;
}

interface ParentContext {
  areaPath: string;
  iterationPath: string;
  title: string;
  parentUrl: string;
}

async function fetchParentContext(pbiId: number): Promise<ParentContext> {
  const witClient = await getWitClient();
  const project = getProject();
  const org = getOrg();

  const wi = await witClient.getWorkItem(
    pbiId,
    ['System.Title', 'System.AreaPath', 'System.IterationPath'],
    undefined,
    undefined,
    project
  );

  if (!wi?.fields) throw new Error(`Parent PBI #${pbiId} not found.`);

  return {
    title: wi.fields['System.Title'] ?? '',
    areaPath: wi.fields['System.AreaPath'] ?? project,
    iterationPath: wi.fields['System.IterationPath'] ?? project,
    parentUrl: `https://${org}/${project}/_apis/wit/workItems/${pbiId}`,
  };
}

export async function createChildTasks(input: CreateTasksInput): Promise<CreatedTask[]> {
  const witClient = await getWitClient();
  const project = getProject();
  const org = getOrg();

  // Fetch parent PBI to inherit area + iteration so tasks land on the same board and sprint
  const parent = await fetchParentContext(input.pbi_id);

  const created: CreatedTask[] = [];

  for (const task of input.tasks) {
    const estimateHours = task.original_estimate_hours ?? null;
    const remainingHours = task.remaining_work_hours ?? estimateHours;

    const patchDoc: Array<{ op: string; path: string; value: unknown }> = [
      { op: 'add', path: '/fields/System.Title',                         value: task.title },
      { op: 'add', path: '/fields/Microsoft.VSTS.Common.Activity',       value: task.activity },
      { op: 'add', path: '/fields/Microsoft.VSTS.Common.Priority',       value: task.priority },

      // Inherit area + iteration from parent PBI → appears on same board & sprint
      { op: 'add', path: '/fields/System.AreaPath',                      value: parent.areaPath },
      { op: 'add', path: '/fields/System.IterationPath',                 value: parent.iterationPath },

      // Parent-child hierarchy link
      {
        op: 'add',
        path: '/relations/-',
        value: {
          rel: 'System.LinkTypes.Hierarchy-Reverse',
          url: parent.parentUrl,
          attributes: { comment: `Child task of PBI #${input.pbi_id}` },
        },
      },
    ];

    if (task.description) {
      patchDoc.push({ op: 'add', path: '/fields/System.Description', value: task.description });
    }
    if (estimateHours !== null) {
      patchDoc.push({ op: 'add', path: '/fields/Microsoft.VSTS.Scheduling.OriginalEstimate', value: estimateHours });
      patchDoc.push({ op: 'add', path: '/fields/Microsoft.VSTS.Scheduling.RemainingWork',    value: remainingHours ?? estimateHours });
    }
    if (remainingHours !== null && estimateHours === null) {
      patchDoc.push({ op: 'add', path: '/fields/Microsoft.VSTS.Scheduling.RemainingWork',    value: remainingHours });
    }
    if (task.assigned_to) {
      patchDoc.push({ op: 'add', path: '/fields/System.AssignedTo', value: task.assigned_to });
    }

    if (input.custom_fields) {
      for (const [key, value] of Object.entries(input.custom_fields)) {
        patchDoc.push({ op: 'add', path: `/fields/${key}`, value });
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const wi = await witClient.createWorkItem(null as any, patchDoc, project, 'Task');
    if (!wi.id) throw new Error(`Failed to create task: "${task.title}"`);

    created.push({
      id: wi.id,
      title: task.title,
      activity: task.activity,
      estimateHours,
      areaPath: parent.areaPath,
      iterationPath: parent.iterationPath,
      url: `https://${org}/${project}/_workitems/edit/${wi.id}`,
    });
  }

  return created;
}

export function formatCreatedTasks(pbiId: number, tasks: CreatedTask[]): string {
  if (!tasks.length) return 'No tasks were created.';

  const first = tasks[0];
  const lines = [
    `✅ Created ${tasks.length} task(s) under PBI #${pbiId}`,
    `   Area:      ${first.areaPath}`,
    `   Iteration: ${first.iterationPath}`,
    `   (inherited from parent — tasks will appear on the same board and sprint)\n`,
  ];

  for (const t of tasks) {
    const est = t.estimateHours ? ` | ${t.estimateHours}h` : '';
    lines.push(`  #${t.id} [${t.activity}] ${t.title}${est}`);
    lines.push(`  ${t.url}`);
    lines.push('');
  }

  return lines.join('\n');
}
