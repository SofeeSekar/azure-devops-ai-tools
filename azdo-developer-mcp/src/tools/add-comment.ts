import { z } from 'zod';
import { getWitClient, getProject } from '../azdo/client.js';

export const addCommentSchema = z.object({
  work_item_id: z.number().int().positive().describe('The work item ID to add the comment to (PBI or Task)'),
  comment: z.string().min(1).describe('The comment text to add'),
});

export type AddCommentInput = z.infer<typeof addCommentSchema>;

export async function addComment(input: AddCommentInput): Promise<{ id: number; url: string }> {
  const witClient = await getWitClient();
  const project = getProject();

  await witClient.addComment(
    { text: input.comment },
    project,
    input.work_item_id
  );

  return {
    id: input.work_item_id,
    url: `https://${process.env.ADO_ORG}/${project}/_workitems/edit/${input.work_item_id}`,
  };
}
