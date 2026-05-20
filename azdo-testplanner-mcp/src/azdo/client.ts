import * as azdev from 'azure-devops-node-api';
import type { IWorkItemTrackingApi } from 'azure-devops-node-api/WorkItemTrackingApi.js';
import type { ITestPlanApi } from 'azure-devops-node-api/TestPlanApi.js';

let _connection: azdev.WebApi | null = null;

function getConfig() {
  const org = process.env.ADO_ORG;
  const project = process.env.ADO_PROJECT;
  const pat = process.env.ADO_PAT;

  if (!org || !project || !pat) {
    throw new Error(
      'Missing required env vars: ADO_ORG, ADO_PROJECT, ADO_PAT. ' +
      'Set these in your mcp.json env block.'
    );
  }

  return { org, project, pat };
}

function getConnection(): azdev.WebApi {
  if (_connection) return _connection;

  const { org, pat } = getConfig();
  // Support both dev.azure.com and legacy visualstudio.com URLs
  const orgUrl = org.includes('.')
    ? `https://${org}`
    : `https://${org}.visualstudio.com`;
  const authHandler = azdev.getPersonalAccessTokenHandler(pat);
  _connection = new azdev.WebApi(orgUrl, authHandler);
  return _connection;
}

export async function getWorkItemClient(): Promise<IWorkItemTrackingApi> {
  return getConnection().getWorkItemTrackingApi();
}

export async function getTestPlanClient(): Promise<ITestPlanApi> {
  return getConnection().getTestPlanApi();
}

export function getProject(): string {
  return getConfig().project;
}

export function getOrg(): string {
  return getConfig().org;
}
