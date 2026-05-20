# azure-devops-ai-tools

A collection of AI-powered tools for Azure DevOps — built with the Anthropic Claude API, MCP (Model Context Protocol), and Azure Functions.

All three tools connect to your Azure DevOps organisation via a Personal Access Token (PAT). No data is stored outside your own environment.

---

## Tools

### 1. `azdo-developer-mcp` — Developer Task Agent

An MCP server that gives GitHub Copilot (or Claude Code) direct access to your Azure DevOps board. From inside VS Code chat you can:

- View your sprint items, past-month activity, or all open work
- Read any work item by ID (PBI, Task, Bug)
- Create child tasks under a PBI — area path and sprint are automatically inherited
- Add comments to any work item
- Update state, estimates, assignments, story points, and custom fields

**Tech:** Node.js · TypeScript · MCP SDK · azure-devops-node-api

**Setup:** [azdo-developer-mcp/README coming soon — see `.vscode/mcp.json` for config]

---

### 2. `azdo-testplanner-mcp` — AI Test Plan Generator (MCP)

An MCP server that reads a PBI from Azure DevOps and helps you generate a comprehensive test plan — either as a formatted Excel file or directly inside ADO Test Plans.

Workflow:
1. "Create a test plan for PBI #1234"
2. Copilot fetches the PBI and asks for tester details
3. Generates 15–25 test cases covering all acceptance criteria
4. You review and edit in chat
5. Exports to `.xlsx` or creates an Inactive draft in ADO (your choice)

**Tech:** Node.js · TypeScript · MCP SDK · azure-devops-node-api · ExcelJS

**Setup:** [azdo-testplanner-mcp/README.md](azdo-testplanner-mcp/README.md)

---

### 3. `azdo-testplanner-extension` — AI Test Plan Generator (ADO Extension)

A browser extension that adds a "🤖 Test Plan" tab directly to every work item in Azure DevOps. One click generates test cases using Claude, shows a review UI, then creates a draft test plan — all without leaving ADO.

Architecture:
- **Frontend:** ADO Extension panel (vanilla JS + VSS SDK)
- **Backend:** Azure Function (Node.js) — calls ADO REST API and Anthropic Claude API

**Tech:** Azure Functions · TypeScript · Anthropic Claude API · azure-devops-node-api · VSS Extension SDK

**Setup:** [azdo-testplanner-extension/README.md](azdo-testplanner-extension/README.md)

---

## Prerequisites (all tools)

- **Node.js 18+**
- **Azure DevOps** organisation with a PAT (Personal Access Token)
- **VS Code** with GitHub Copilot extension (for MCP tools)
- **Anthropic API key** (for the ADO Extension only — the MCP tools use Copilot's built-in LLM)

---

## Quick start

Each tool has its own folder with a `package.json`. Install and build independently:

```bash
cd azdo-developer-mcp
npm install
npm run build

cd ../azdo-testplanner-mcp
npm install
npm run build
```

Then configure `.vscode/mcp.json` with your `ADO_ORG`, `ADO_PROJECT`, and `ADO_PAT`.

> **Security:** Never commit your PAT. Keep credentials in your user-level MCP config
> (`%USERPROFILE%\.vscode\mcp.json`) or in Azure Function Application Settings.

---

## Repository structure

```
azure-devops-ai-tools/
├── azdo-developer-mcp/           # MCP server — developer board assistant
├── azdo-testplanner-mcp/         # MCP server — test plan generator (Excel output)
├── azdo-testplanner-extension/   # ADO Extension + Azure Function backend
├── .gitignore
├── README.md
└── AI_GUIDE.md                   # AI technologies used in this project
```

---

## See also

- [AI_GUIDE.md](AI_GUIDE.md) — full breakdown of AI technologies used
- [azdo-testplanner-mcp/README.md](azdo-testplanner-mcp/README.md) — detailed setup for the MCP test planner
- [azdo-testplanner-extension/README.md](azdo-testplanner-extension/README.md) — deployment guide for the ADO Extension
