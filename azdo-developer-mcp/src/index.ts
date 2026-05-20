#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { getMyItems, getMyItemsSchema, formatMyItems } from './tools/get-my-items.js';
import { createChildTasks, createTasksSchema, formatCreatedTasks } from './tools/create-tasks.js';
import { addComment, addCommentSchema } from './tools/add-comment.js';
import { updateWorkItem, updateItemSchema } from './tools/update-item.js';
import { getWorkItem, getWorkItemSchema, getPbiChildren, getPbiChildrenSchema } from './tools/get-work-item.js';

const server = new McpServer({
  name: 'azdo-developer',
  version: '1.0.0',
});

// ── Tool 1: Get my PBIs / tasks ──────────────────────────────────────────────
server.tool(
  'get_my_items',
  [
    'Fetch work items (PBIs, Tasks, Bugs) assigned to the current user from Azure DevOps.',
    'Use filter="current" for active sprint items, "past_month" for recently worked items,',
    '"all_open" for everything open and assigned to me.',
    'Call this first to let the developer choose which PBI to work on.',
  ].join(' '),
  getMyItemsSchema.shape,
  async (input) => {
    const items = await getMyItems(input);
    return {
      content: [{ type: 'text', text: formatMyItems(items) }],
    };
  }
);

// ── Tool 2: Create child tasks under a PBI ───────────────────────────────────
server.tool(
  'create_child_tasks',
  [
    'Create one or more child Task work items under a PBI in Azure DevOps.',
    'Area path, iteration path (sprint) and board placement are AUTOMATICALLY inherited from the parent PBI',
    '— tasks will appear on the same board and sprint without any extra input.',
    'The parent-child hierarchy link is set so tasks appear nested under the PBI.',
    'Always call get_work_item or get_pbi_children first to read the PBI.',
    'Show the proposed task list to the developer for review BEFORE creating.',
    'Each task needs a title and activity type (Development / Code Review / Testing / Design etc.).',
    'Ask for hour estimates if not provided.',
    'Typical task breakdown for a development PBI: Analysis (2h), Development, Unit Tests, Code Review (1h), Deployment (1h).',
  ].join(' '),
  createTasksSchema.shape,
  async (input) => {
    const tasks = await createChildTasks(input);
    return {
      content: [{ type: 'text', text: formatCreatedTasks(input.pbi_id, tasks) }],
    };
  }
);

// ── Tool 3: Add a comment to a work item ─────────────────────────────────────
server.tool(
  'add_comment',
  [
    'Add a comment to any Azure DevOps work item (PBI, Task, Bug).',
    'Use this to log progress updates, blockers, notes, or decisions.',
    'Example: "Started implementation. DB schema changes done, working on API layer."',
  ].join(' '),
  addCommentSchema.shape,
  async (input) => {
    const result = await addComment(input);
    return {
      content: [{
        type: 'text',
        text: [
          `✅ Comment added to work item #${result.id}.`,
          `View: ${result.url}`,
        ].join('\n'),
      }],
    };
  }
);

// ── Tool 4: Update a work item's fields ──────────────────────────────────────
server.tool(
  'update_work_item',
  [
    'Update fields on any Azure DevOps work item.',
    'Supports: state, assigned_to, remaining_work_hours, original_estimate_hours,',
    'story_points, title, description, priority, tags, and any custom_fields.',
    'Use this to move tasks to Active/Done, update remaining hours, reassign, etc.',
    'Always confirm with the user before updating state to Done or Closed.',
  ].join(' '),
  updateItemSchema.shape,
  async (input) => {
    const result = await updateWorkItem(input);
    return {
      content: [{
        type: 'text',
        text: [
          `✅ Updated work item #${result.id}: ${result.title}`,
          `Fields changed: ${result.updatedFields}`,
          `State: ${result.state}`,
          `View: ${result.url}`,
        ].join('\n'),
      }],
    };
  }
);

// ── Tool 5: Fetch any single work item by ID ─────────────────────────────────
server.tool(
  'get_work_item',
  [
    'Fetch full details of any work item by ID — PBI, Task, Bug, regardless of who it is assigned to.',
    'Use this when the developer gives you a specific ticket number.',
    'Returns title, state, assignee, estimates, description, and acceptance criteria.',
  ].join(' '),
  getWorkItemSchema.shape,
  async (input) => {
    const { formatted } = await getWorkItem(input);
    return { content: [{ type: 'text', text: formatted }] };
  }
);

// ── Tool 6: Get all child tasks of a PBI ─────────────────────────────────────
server.tool(
  'get_pbi_children',
  [
    'Get all child tasks (or any child work items) under a specific PBI.',
    'Use this when a developer says "show me the tasks under PBI #XXXX" or',
    '"what tasks do I have under this PBI?" — even if the PBI is assigned to someone else.',
    'Returns each child task with its state, assignee, and remaining hours.',
  ].join(' '),
  getPbiChildrenSchema.shape,
  async (input) => {
    const result = await getPbiChildren(input);
    return { content: [{ type: 'text', text: result.formatted }] };
  }
);

// ── Start ────────────────────────────────────────────────────────────────────
const transport = new StdioServerTransport();
await server.connect(transport);
