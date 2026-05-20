# azdo-testplanner-mcp

An MCP (Model Context Protocol) server that connects GitHub Copilot (or Claude Code) to Azure DevOps — read a PBI, generate test cases using AI, and create a draft test plan ready for tester review.

---

## How It Works

```
You:      "Create a test plan for PBI #4521"
Copilot:  → calls get_pbi        (fetches title, description, acceptance criteria from ADO)
          → generates test cases  (uses its own LLM — no external AI call in the server)
          → shows you the draft   (you review/edit in chat)
You:      "Looks good, create it"
Copilot:  → calls create_draft_test_plan  (creates Inactive plan + test cases in ADO)
          → shows plan link + ID
You:      "Approve it"
Copilot:  → calls approve_test_plan       (activates the plan — now visible to the team)
```

The plan is always created as **Inactive (draft)** first. Nothing goes live without your explicit approval.

---

## Prerequisites

- VS Code with the **GitHub Copilot** extension (agent mode)
- Access to an Azure DevOps organisation
- Node.js 18+

---

## Setup

### Step 1 — Create an Azure DevOps PAT

In Azure DevOps → **User Settings** → **Personal Access Tokens** → **New Token**

Set the minimum required scopes:

| Scope | Permission |
|---|---|
| Work Items | Read & Write |
| Test Management | Read & Write |

Copy the token — you will not see it again.

---

### Step 2 — Configure VS Code

The `.vscode/mcp.json` file in this repo is your MCP config. Fill in your values:

```json
{
  "servers": {
    "azdo-testplanner": {
      "type": "stdio",
      "command": "node",
      "args": ["ABSOLUTE_PATH_TO/azure-devops-ai-tools/azdo-testplanner-mcp/dist/index.js"],
      "env": {
        "ADO_ORG": "YOUR_ORG.visualstudio.com",
        "ADO_PROJECT": "YOUR_ADO_PROJECT",
        "ADO_PAT": "paste-your-pat-here"
      }
    }
  }
}
```

> **Security — never commit your PAT.**
> Use one of these safer options instead:
>
> **Option A — User-level MCP config (recommended):**
> Place the config with your PAT in `%USERPROFILE%\.vscode\mcp.json`
> so it never touches your repo.
>
> **Option B — Keep `.vscode/mcp.json` in the repo but without the PAT:**
> Use a placeholder and document that each developer fills in their own.

---

### Step 3 — Enable Agent Mode in VS Code

1. Open Copilot Chat — `Ctrl+Alt+I`
2. Click the dropdown next to the chat input → select **Agent**
3. Click the 🔧 tools icon — you should see `azdo-testplanner` listed with its tools
4. If the server is not listed, press `Ctrl+Shift+P` → **MCP: List Servers** to check status

---

## Usage

### Basic

```
Create a test plan for PBI #4521
```

### With more control

```
Read PBI #4521 and suggest test cases — don't create anything yet
```

```
Create a draft test plan for PBI #4521 using Sprint 3 as the iteration
```

```
Approve test plan 987
```

---

## Tools Reference

### `get_pbi`

Fetches a Product Backlog Item from Azure DevOps.

| Parameter | Type | Description |
|---|---|---|
| `pbi_id` | number | The PBI work item ID |

Returns: title, description, acceptance criteria, state, tags, area, iteration path.

---

### `create_draft_test_plan`

Creates an **Inactive** test plan with a test suite and individual test cases in Azure DevOps. Nothing is visible to the team until approved.

| Parameter | Type | Description |
|---|---|---|
| `pbi_id` | number | Source PBI — linked to the plan |
| `plan_name` | string | e.g. `"PBI #4521 - SSO Login"` |
| `suite_name` | string | e.g. `"Functional Tests"` |
| `iteration_path` | string | e.g. `"MyProject"` or `"MyProject\\Sprint 3"` |
| `test_cases` | array | See below |

Each test case:

```json
{
  "title": "Valid SSO credentials redirect to dashboard",
  "priority": 2,
  "steps": [
    { "action": "Navigate to login page", "expected": "Login page loads" },
    { "action": "Click 'Sign in with SSO'", "expected": "Redirected to SSO provider" },
    { "action": "Enter valid credentials", "expected": "Redirected back, user logged in" }
  ]
}
```

Priority: `1` = Critical, `2` = High, `3` = Medium, `4` = Low

---

### `approve_test_plan`

Activates a draft test plan (changes state from `Inactive` → `Active`).

| Parameter | Type | Description |
|---|---|---|
| `plan_id` | number | The plan ID returned by `create_draft_test_plan` |

---

## Local Development

```bash
npm install
npm run dev        # runs with tsx watch — auto-reloads on save
npm run build      # compile to dist/
```

### Test with Claude Code (no Copilot needed)

```bash
claude mcp add azdo-testplanner -- npx tsx src/index.ts
```

Then in Claude Code:
```
/mcp azdo-testplanner get_pbi {"pbi_id": 1234}
```

---

## Project Structure

```
azdo-testplanner-mcp/
├── src/
│   ├── index.ts              # MCP server — registers all tools
│   ├── azdo/
│   │   └── client.ts         # Azure DevOps REST client (PAT auth)
│   └── tools/
│       ├── get-pbi.ts              # Fetch + format PBI
│       ├── create-draft.ts         # Create Inactive test plan + test cases
│       ├── approve-plan.ts         # Activate a draft plan
│       ├── list-required-fields.ts # Introspect ADO process template fields
│       ├── questionnaire.ts        # Collect tester details before Excel generation
│       └── generate-excel.ts       # Generate .xlsx test plan from template
├── template/
│   ├── README.md             # Template format documentation
│   └── TestPlanTemplate.xlsx # Your Excel template (not committed)
├── .vscode/
│   └── mcp.json              # VS Code MCP server config (fill in your values)
├── .gitignore
├── package.json
└── tsconfig.json
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `Missing required env vars` | Check `ADO_ORG`, `ADO_PROJECT`, `ADO_PAT` are set in `mcp.json` env block |
| `PBI #X not found` | Confirm the ID exists in the configured project and your PAT has Work Items: Read |
| `Failed to create test plan` | PAT needs Test Management: Read & Write |
| Server not showing in Copilot | `Ctrl+Shift+P` → MCP: Restart Server |
| `iteration` errors | Use your project name as the iteration path, e.g. `"MyProject"` |
| Template not found | Place `TestPlanTemplate.xlsx` in the `template/` folder |
