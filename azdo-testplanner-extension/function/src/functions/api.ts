import { app, HttpRequest, HttpResponseInit, InvocationContext } from '@azure/functions';
import { fetchPbi, fetchRequiredFields, createDraftPlan, activatePlan } from '../shared/adoClient.js';
import { generateTestCases } from '../shared/aiClient.js';

const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? 'https://YOUR_ORG.visualstudio.com';

function cors(res: HttpResponseInit): HttpResponseInit {
  return {
    ...res,
    headers: {
      'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Content-Type': 'application/json',
      ...res.headers,
    },
  };
}

function ok(data: unknown): HttpResponseInit {
  return cors({ status: 200, body: JSON.stringify(data) });
}

function err(status: number, message: string): HttpResponseInit {
  return cors({ status, body: JSON.stringify({ error: message }) });
}

// ── OPTIONS preflight (CORS) ─────────────────────────────────────────────────
app.http('preflight', {
  methods: ['OPTIONS'],
  route: '{*path}',
  authLevel: 'anonymous',
  handler: async () => cors({ status: 204 }),
});

// ── GET /api/pbi/{id} ────────────────────────────────────────────────────────
app.http('getPbi', {
  methods: ['GET'],
  route: 'pbi/{id}',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> => {
    const id = parseInt(req.params.id ?? '', 10);
    if (isNaN(id)) return err(400, 'Invalid PBI id.');
    try {
      const pbi = await fetchPbi(id);
      return ok(pbi);
    } catch (e: any) {
      ctx.error('getPbi error', e);
      return err(500, e.message);
    }
  },
});

// ── POST /api/generate ────────────────────────────────────────────────────────
// Body: { pbiId: number }
app.http('generate', {
  methods: ['POST'],
  route: 'generate',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> => {
    try {
      const body = await req.json() as { pbiId: number };
      if (!body.pbiId) return err(400, 'pbiId is required.');
      const pbi = await fetchPbi(body.pbiId);
      const testCases = await generateTestCases(pbi);
      return ok({ pbi, testCases });
    } catch (e: any) {
      ctx.error('generate error', e);
      return err(500, e.message);
    }
  },
});

// ── POST /api/create-plan ─────────────────────────────────────────────────────
// Body: { pbiId, planName, suiteName, iterationPath, testCases, customFields? }
app.http('createPlan', {
  methods: ['POST'],
  route: 'create-plan',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> => {
    try {
      const body = await req.json() as {
        pbiId: number;
        planName: string;
        suiteName: string;
        iterationPath: string;
        testCases: Array<{ title: string; priority: number; steps: Array<{ action: string; expected: string }> }>;
        customFields?: Record<string, string | number>;
      };
      if (!body.pbiId || !body.planName || !body.testCases?.length) {
        return err(400, 'pbiId, planName and testCases are required.');
      }
      const result = await createDraftPlan(body);
      return ok(result);
    } catch (e: any) {
      ctx.error('createPlan error', e);
      return err(500, e.message);
    }
  },
});

// ── POST /api/approve-plan ────────────────────────────────────────────────────
// Body: { planId: number }
app.http('approvePlan', {
  methods: ['POST'],
  route: 'approve-plan',
  authLevel: 'anonymous',
  handler: async (req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> => {
    try {
      const body = await req.json() as { planId: number };
      if (!body.planId) return err(400, 'planId is required.');
      const result = await activatePlan(body.planId);
      return ok(result);
    } catch (e: any) {
      ctx.error('approvePlan error', e);
      return err(500, e.message);
    }
  },
});

// ── GET /api/required-fields ──────────────────────────────────────────────────
app.http('requiredFields', {
  methods: ['GET'],
  route: 'required-fields',
  authLevel: 'anonymous',
  handler: async (_req: HttpRequest, ctx: InvocationContext): Promise<HttpResponseInit> => {
    try {
      const fields = await fetchRequiredFields();
      return ok(fields);
    } catch (e: any) {
      ctx.error('requiredFields error', e);
      return err(500, e.message);
    }
  },
});
