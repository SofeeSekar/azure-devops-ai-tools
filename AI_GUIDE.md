# AI Technologies Used

This document describes every AI technology, protocol, and library used across the tools in this repository.

---

## 1. Anthropic Claude API

**Used in:** `azdo-testplanner-extension/function/src/shared/aiClient.ts`

**What it does:** Generates structured test cases from a PBI's acceptance criteria. The function sends the PBI title, description, and acceptance criteria to Claude and receives a JSON array of test cases with steps.

**Model:** `claude-opus-4-5` (update to the latest Claude model as needed — see [Anthropic model docs](https://docs.anthropic.com/en/docs/about-claude/models))

**SDK:** `@anthropic-ai/sdk`

**Pattern used:**
```typescript
const message = await client.messages.create({
  model: 'claude-opus-4-5',
  max_tokens: 4096,
  messages: [{ role: 'user', content: userContent }],
  system: SYSTEM_PROMPT,
});
```

**Prompt design:** The system prompt instructs Claude to act as a senior QA engineer and return only valid JSON. The user message contains the PBI details. Output is parsed and validated before use.

**Cost:** ~£0.01–0.05 per test plan generated (5–12 test cases). Typical team usage under £5/month.

---

## 2. Model Context Protocol (MCP)

**Used in:** `azdo-developer-mcp/`, `azdo-testplanner-mcp/`

**What it does:** MCP is an open protocol (by Anthropic) that lets AI assistants — GitHub Copilot, Claude Code, and others — call external tools via a standardised interface. Each MCP server exposes a set of typed tools that the AI can call during a conversation.

**SDK:** `@modelcontextprotocol/sdk`

**Transport:** `StdioServerTransport` — the server runs as a local Node.js process, communicating over stdin/stdout. VS Code Copilot launches it automatically when agent mode is active.

**Tools registered:**

| Server | Tool | Purpose |
|--------|------|---------|
| `azdo-developer-mcp` | `get_my_items` | Fetch sprint/open items for the current user |
| | `get_work_item` | Fetch any work item by ID |
| | `get_pbi_children` | List child tasks of a PBI |
| | `create_child_tasks` | Create tasks under a PBI (inherits area + sprint) |
| | `add_comment` | Post a comment to any work item |
| | `update_work_item` | Update state, estimates, assignee, custom fields |
| `azdo-testplanner-mcp` | `get_pbi` | Fetch PBI with acceptance criteria |
| | `get_test_plan_questionnaire` | Collect tester details before generation |
| | `generate_test_plan_excel` | Generate formatted `.xlsx` test plan |
| | `create_draft_test_plan` | Create Inactive test plan in ADO Test Plans |
| | `approve_test_plan` | Activate a draft test plan |
| | `list_required_fields` | Introspect ADO process template fields |

**Schema validation:** All tool inputs are validated with [Zod](https://zod.dev/) schemas before execution.

**LLM used:** The MCP servers themselves make no AI API calls. The intelligence (test case generation, task breakdown suggestions, etc.) comes from the host LLM — GitHub Copilot or Claude Code — which reads the tool outputs and reasons over them.

---

## 3. GitHub Copilot / Claude Code — LLM Host

**Used with:** Both MCP servers

**What it does:** When a developer opens VS Code in agent mode, the AI assistant (Copilot or Claude Code) orchestrates the MCP tools. It decides when to call tools, interprets their results, and generates responses — no manual tool invocation needed.

**Integration:** The MCP servers register with VS Code via `.vscode/mcp.json`. The host LLM discovers available tools automatically and calls them as needed during conversation.

**No API key required** for the MCP servers themselves — the host LLM handles all reasoning.

---

## 4. Azure Functions (AI backend hosting)

**Used in:** `azdo-testplanner-extension/function/`

**What it does:** Hosts the Anthropic API calls serverlessly. The ADO Extension frontend cannot call the Anthropic API directly (CORS + key security), so all AI calls go through this Azure Function backend.

**Runtime:** Node.js 20 on Azure Functions v4

**Endpoints:**
- `GET /api/pbi/{id}` — fetch PBI from ADO
- `POST /api/generate` — call Claude to generate test cases
- `POST /api/create-plan` — create test plan in ADO Test Plans
- `POST /api/approve-plan` — activate a draft test plan
- `GET /api/required-fields` — introspect ADO process template

**Cost:** Azure Functions Consumption plan includes 1 million free invocations/month — effectively free at typical team usage.

---

## 5. ExcelJS

**Used in:** `azdo-testplanner-mcp/src/tools/generate-excel.ts`

**What it does:** Loads a pre-formatted Excel template (`TestPlanTemplate.xlsx`), fills in AI-generated test case data (metadata cells, test case rows, step columns), and saves the result to the user's Downloads folder.

**Why a template approach:** Loading an existing `.xlsx` preserves all cell formatting, merged cells, data validation dropdowns, conditional formatting references, and formulas — which would be very complex to recreate programmatically.

**Library:** `exceljs` ^4.4.0

---

## 6. Azure DevOps Node API

**Used in:** All three tools

**What it does:** Wraps the Azure DevOps REST API for work item tracking and test plan management. Handles PAT authentication, request signing, and response parsing.

**Library:** `azure-devops-node-api` ^14.1.0

**APIs used:**
- `WorkItemTrackingApi` — CRUD for PBIs, tasks, bugs; WIQL queries
- `TestPlanApi` — create/update/activate test plans and suites

---

## Summary

| Technology | Role | Used by |
|---|---|---|
| Anthropic Claude API | AI test case generation | Extension function |
| MCP SDK | Tool protocol for Copilot/Claude Code | Both MCP servers |
| GitHub Copilot / Claude Code | LLM host — reasoning + orchestration | Both MCP servers |
| Azure Functions | Serverless AI backend | Extension |
| ExcelJS | Excel test plan generation | Test planner MCP |
| azure-devops-node-api | ADO REST API client | All three tools |
| Zod | Schema validation for MCP tool inputs | Both MCP servers |
