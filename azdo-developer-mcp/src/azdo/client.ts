import * as azdev from 'azure-devops-node-api';
import type { IWorkItemTrackingApi } from 'azure-devops-node-api/WorkItemTrackingApi.js';

let _connection: azdev.WebApi | null = null;

function getConfig() {
  const org = process.env.ADO_ORG;
  const project = process.env.ADO_PROJECT;
  const pat = process.env.ADO_PAT;
  if (!org || !project || !pat) {
    throw new Error('Missing env vars: ADO_ORG, ADO_PROJECT, ADO_PAT');
  }
  return { org, project, pat };
}

function getConnection(): azdev.WebApi {
  if (_connection) return _connection;
  const { org, pat } = getConfig();
  const orgUrl = org.includes('.') ? `https://${org}` : `https://${org}.visualstudio.com`;
  _connection = new azdev.WebApi(orgUrl, azdev.getPersonalAccessTokenHandler(pat));
  return _connection;
}

export async function getWitClient(): Promise<IWorkItemTrackingApi> {
  return getConnection().getWorkItemTrackingApi();
}

export function getProject(): string { return getConfig().project; }
export function getOrg(): string { return getConfig().org; }
