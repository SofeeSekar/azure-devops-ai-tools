# AI Test Plan Generator — ADO Extension

Adds a "🤖 Test Plan" tab to every work item in Azure DevOps.
One click generates test cases from the PBI's acceptance criteria, shows a review screen, then creates a draft test plan — all without leaving Azure DevOps.

---

## How to deploy (step by step)

### Step 1 — Deploy the Azure Function

1. Open Azure Portal → Create a resource → **Function App**
   - Runtime: Node.js 20
   - OS: Windows or Linux
   - Plan: Consumption (free tier)

2. Once created, go to **Configuration → Application Settings** and add:

   | Name | Value |
   |---|---|
   | `ADO_ORG` | `YOUR_ORG.visualstudio.com` |
   | `ADO_PROJECT` | `YOUR_ADO_PROJECT` |
   | `ADO_PAT` | your service account PAT |
   | `ANTHROPIC_API_KEY` | your Anthropic API key |
   | `ALLOWED_ORIGIN` | `https://YOUR_ORG.visualstudio.com` |

3. Deploy the function code:
   ```bash
   cd function
   npm install
   npm run build
   func azure functionapp publish YOUR_FUNCTION_APP_NAME
   ```

4. Note your Function App URL: `https://YOUR_FUNCTION_APP.azurewebsites.net`

---

### Step 2 — Update the extension with your Function URL

In `extension/panel/app.js`, line 3 — replace:
```js
const API_BASE = 'https://YOUR_FUNCTION_APP.azurewebsites.net/api';
```
With your actual URL.

---

### Step 3 — Create an ADO Publisher account (one-time)

1. Go to: https://marketplace.visualstudio.com/manage
2. Sign in with your Microsoft/work account
3. Create a publisher — choose any publisher ID and update `vss-extension.json` to match
4. This is free and instant

---

### Step 4 — Package and publish the extension

Install the packaging tool:
```bash
npm install -g tfx-cli
```

Package it:
```bash
cd extension
tfx extension create --manifest-globs vss-extension.json --output-path ../dist
```

Publish privately to your org:
```bash
tfx extension publish --manifest-globs vss-extension.json \
  --publisher your-publisher-id \
  --token YOUR_MARKETPLACE_PAT
```

Or upload manually:
1. Go to https://marketplace.visualstudio.com/manage
2. Click **New Extension → Azure DevOps**
3. Upload the `.vsix` file from the `dist/` folder
4. Set visibility to **Private**
5. Share it with your organisation

---

### Step 5 — Install in your organisation

1. Go to `https://YOUR_ORG.visualstudio.com/_settings/extensions`
2. Find **AI Test Plan Generator**
3. Click **Install** — instantly available org-wide

---

## Using the extension

1. Open any PBI in Azure DevOps
2. Click the **🤖 Test Plan** tab
3. Click **✨ Generate Test Cases**
4. Review the generated test cases — expand each to see steps, remove any you don't want
5. Click **✅ Create Draft Test Plan** — creates as Inactive in ADO Test Plans
6. Click **🚀 Activate Plan** when ready — makes it visible to the team

---

## Project structure

```
azdo-testplanner-extension/
├── function/                     # Azure Function backend
│   ├── src/
│   │   ├── functions/api.ts      # All HTTP endpoints
│   │   └── shared/
│   │       ├── adoClient.ts      # Azure DevOps REST calls
│   │       └── aiClient.ts       # Anthropic AI (test case generation)
│   ├── host.json
│   ├── local.settings.json.example
│   └── package.json
└── extension/                    # ADO Extension (frontend)
    ├── vss-extension.json        # Extension manifest
    └── panel/
        ├── index.html            # Panel UI
        ├── app.js                # Panel logic
        └── app.css               # Styling
```

---

## Costs

| Component | Cost |
|---|---|
| Azure Function | Free (Consumption plan, 1M free calls/month) |
| ADO Extension publishing | Free (private extension) |
| Anthropic API | ~£0.01–0.05 per test plan generated |

Typical team usage: **under £5/month**.
