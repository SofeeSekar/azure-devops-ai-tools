import { z } from 'zod';
import { WorkItemTypeFieldsExpandLevel } from 'azure-devops-node-api/interfaces/WorkItemTrackingInterfaces.js';
import { getWorkItemClient, getProject } from '../azdo/client.js';

export const listRequiredFieldsSchema = z.object({
  work_item_types: z
    .array(z.string())
    .optional()
    .describe(
      'Work item types to inspect. Defaults to ["Test Plan", "Test Case"] if omitted.'
    ),
});

export type ListRequiredFieldsInput = z.infer<typeof listRequiredFieldsSchema>;

export interface FieldInfo {
  displayName: string;
  referenceName: string;
  alwaysRequired: boolean;
  defaultValue: string | null;
  allowedValues: string[];
}

export interface WorkItemTypeFields {
  workItemType: string;
  requiredFields: FieldInfo[];
  optionalFieldsWithDefaults: FieldInfo[];
}

const BUILT_IN_FIELD_PREFIXES = [
  'System.',
  'Microsoft.VSTS.TCM.',
  'Microsoft.VSTS.Common.Priority',
  'Microsoft.VSTS.Common.Severity',
];

function isBuiltIn(referenceName: string): boolean {
  return BUILT_IN_FIELD_PREFIXES.some(prefix => referenceName.startsWith(prefix));
}

export async function listRequiredFields(
  input: ListRequiredFieldsInput
): Promise<WorkItemTypeFields[]> {
  const witClient = await getWorkItemClient();
  const project = getProject();

  const types = input.work_item_types ?? ['Test Plan', 'Test Case'];
  const results: WorkItemTypeFields[] = [];

  for (const type of types) {
    let fields;
    try {
      fields = await witClient.getWorkItemTypeFieldsWithReferences(
        project,
        type,
        WorkItemTypeFieldsExpandLevel.AllowedValues
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Could not read fields for work item type "${type}": ${msg}. Check the type name is exact (case-sensitive).`);
    }

    const requiredFields: FieldInfo[] = [];
    const optionalFieldsWithDefaults: FieldInfo[] = [];

    for (const f of fields) {
      const referenceName = f.referenceName ?? '';
      if (!referenceName || isBuiltIn(referenceName)) continue;

      const info: FieldInfo = {
        displayName: f.name ?? referenceName,
        referenceName,
        alwaysRequired: f.alwaysRequired ?? false,
        defaultValue: f.defaultValue != null ? String(f.defaultValue) : null,
        allowedValues: Array.isArray(f.allowedValues)
          ? f.allowedValues.map(String).filter(Boolean)
          : [],
      };

      if (info.alwaysRequired) {
        requiredFields.push(info);
      } else if (info.defaultValue !== null) {
        optionalFieldsWithDefaults.push(info);
      }
    }

    results.push({ workItemType: type, requiredFields, optionalFieldsWithDefaults });
  }

  return results;
}

export function formatRequiredFields(results: WorkItemTypeFields[]): string {
  const lines: string[] = [];

  for (const { workItemType, requiredFields, optionalFieldsWithDefaults } of results) {
    lines.push(`## ${workItemType}`);
    lines.push('');

    if (requiredFields.length === 0) {
      lines.push('✅ No custom required fields beyond the built-in ones.');
    } else {
      lines.push(`### Required fields (${requiredFields.length})`);
      lines.push('These MUST be passed in `custom_fields` when creating a test plan/case:');
      lines.push('');

      for (const f of requiredFields) {
        lines.push(`**${f.displayName}**`);
        lines.push(`- Reference name: \`${f.referenceName}\``);
        if (f.defaultValue) lines.push(`- Default value: \`${f.defaultValue}\``);
        if (f.allowedValues.length > 0) {
          lines.push(`- Allowed values: ${f.allowedValues.map(v => `\`${v}\``).join(', ')}`);
        }
        lines.push('');
      }

      lines.push('**→ Use in create_draft_test_plan like this:**');
      lines.push('```json');
      const exampleFields: Record<string, string> = {};
      for (const f of requiredFields) {
        const val = f.defaultValue ?? (f.allowedValues[0] ?? 'YOUR_VALUE');
        exampleFields[f.referenceName] = val;
      }
      lines.push(JSON.stringify({ custom_fields: exampleFields }, null, 2));
      lines.push('```');
    }

    if (optionalFieldsWithDefaults.length > 0) {
      lines.push('');
      lines.push(`### Optional fields with defaults (${optionalFieldsWithDefaults.length})`);
      lines.push('These are not required but have defaults you may want to override:');
      lines.push('');
      for (const f of optionalFieldsWithDefaults) {
        const allowedStr = f.allowedValues.length > 0
          ? ` | Allowed: ${f.allowedValues.map(v => `\`${v}\``).join(', ')}`
          : '';
        lines.push(`- **${f.displayName}** (\`${f.referenceName}\`) — default: \`${f.defaultValue}\`${allowedStr}`);
      }
    }

    lines.push('');
    lines.push('---');
    lines.push('');
  }

  return lines.join('\n').trim();
}
