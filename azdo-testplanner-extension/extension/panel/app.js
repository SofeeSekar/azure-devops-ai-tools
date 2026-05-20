// ── Config ────────────────────────────────────────────────────────────────────
// Replace this URL after deploying your Azure Function
const API_BASE = 'https://YOUR_FUNCTION_APP.azurewebsites.net/api';

// ── State ─────────────────────────────────────────────────────────────────────
let currentPbi = null;
let generatedTestCases = [];
let requiredFields = [];
let currentPlanId = null;

// ── SDK init ──────────────────────────────────────────────────────────────────
VSS.init({ explicitNotifyLoaded: true, usePlatformStyles: false });

VSS.require(['TFS/WorkItemTracking/Services'], function (workItemServices) {
  workItemServices.WorkItemFormService.getService().then(function (service) {
    service.getId().then(function (id) {
      if (!id) { showError('Could not determine the current work item ID.'); return; }
      init(id);
    });
  });
  VSS.notifyLoadSucceeded();
});

// ── Init ──────────────────────────────────────────────────────────────────────
async function init(pbiId) {
  showScreen('loading');
  setLoadingMessage('Loading PBI details...');

  try {
    const [pbi, fields] = await Promise.all([
      apiFetch(`/pbi/${pbiId}`),
      apiFetch('/required-fields'),
    ]);

    currentPbi = pbi;
    requiredFields = (fields || []).flatMap(f => f.requiredFields ?? []);

    renderPbiCard(pbi);
    renderCustomFields(requiredFields);
    showScreen('ready');
  } catch (e) {
    showError(`Failed to load PBI #${pbiId}: ${e.message}`);
  }
}

// ── Generate test cases ───────────────────────────────────────────────────────
document.getElementById('btn-generate').addEventListener('click', async () => {
  showScreen('loading');
  setLoadingMessage('Generating test cases with AI...');

  try {
    const data = await apiFetch('/generate', 'POST', { pbiId: currentPbi.id });
    generatedTestCases = data.testCases;
    renderTestCases(generatedTestCases);
    showScreen('review');
  } catch (e) {
    showScreen('ready');
    showError(e.message);
  }
});

// ── Regenerate ────────────────────────────────────────────────────────────────
document.getElementById('btn-regenerate').addEventListener('click', async () => {
  document.getElementById('btn-generate').click();
});

// ── Create draft plan ─────────────────────────────────────────────────────────
document.getElementById('btn-create').addEventListener('click', async () => {
  showScreen('loading');
  setLoadingMessage('Creating draft test plan in Azure DevOps...');

  const customFields = collectCustomFields();

  try {
    const result = await apiFetch('/create-plan', 'POST', {
      pbiId: currentPbi.id,
      planName: `PBI #${currentPbi.id} - ${currentPbi.title}`,
      suiteName: 'Functional Tests',
      iterationPath: currentPbi.iterationPath,
      testCases: generatedTestCases,
      customFields,
    });

    currentPlanId = result.planId;
    renderSuccess(result);
    showScreen('success');
  } catch (e) {
    showScreen('review');
    showError(e.message);
  }
});

// ── Approve plan ──────────────────────────────────────────────────────────────
document.getElementById('btn-approve').addEventListener('click', async () => {
  if (!currentPlanId) return;
  showScreen('loading');
  setLoadingMessage('Activating test plan...');

  try {
    await apiFetch('/approve-plan', 'POST', { planId: currentPlanId });
    document.getElementById('btn-approve').style.display = 'none';
    document.getElementById('approve-note').textContent = '✅ Plan is now Active and visible to the team.';
    showScreen('success');
  } catch (e) {
    showScreen('success');
    showError(e.message);
  }
});

// ── Back button ───────────────────────────────────────────────────────────────
document.getElementById('btn-back').addEventListener('click', () => {
  showScreen('review');
});

// ── Render helpers ─────────────────────────────────────────────────────────────
function renderPbiCard(pbi) {
  document.getElementById('pbi-id').textContent = `PBI #${pbi.id}`;
  document.getElementById('pbi-title').textContent = pbi.title;
  document.getElementById('pbi-state').textContent = pbi.state;
}

function renderCustomFields(fields) {
  const container = document.getElementById('custom-fields-container');
  container.innerHTML = '';
  if (!fields.length) return;

  const title = document.createElement('p');
  title.className = 'section-title';
  title.textContent = 'Required Fields';
  container.appendChild(title);

  fields.forEach(f => {
    const row = document.createElement('div');
    row.className = 'field-row';
    const label = document.createElement('label');
    label.textContent = f.displayName;
    label.setAttribute('for', `field-${f.referenceName}`);
    row.appendChild(label);

    if (f.allowedValues?.length) {
      const select = document.createElement('select');
      select.id = `field-${f.referenceName}`;
      select.dataset.ref = f.referenceName;
      f.allowedValues.forEach(v => {
        const opt = document.createElement('option');
        opt.value = v; opt.textContent = v;
        if (v === f.defaultValue) opt.selected = true;
        select.appendChild(opt);
      });
      row.appendChild(select);
    } else {
      const input = document.createElement('input');
      input.type = 'text';
      input.id = `field-${f.referenceName}`;
      input.dataset.ref = f.referenceName;
      input.value = f.defaultValue ?? '';
      row.appendChild(input);
    }

    container.appendChild(row);
  });
}

function collectCustomFields() {
  const result = {};
  document.querySelectorAll('[data-ref]').forEach(el => {
    result[el.dataset.ref] = el.value;
  });
  return result;
}

function renderTestCases(tcs) {
  const list = document.getElementById('tc-list');
  list.innerHTML = '';
  const labels = ['', 'Critical', 'High', 'Medium', 'Low'];
  const pClass = ['', 'p1', 'p2', 'p3', 'p4'];

  tcs.forEach((tc, idx) => {
    const item = document.createElement('div');
    item.className = 'tc-item';

    const header = document.createElement('div');
    header.className = 'tc-header';

    const badge = document.createElement('span');
    badge.className = `tc-priority ${pClass[tc.priority] || 'p3'}`;
    badge.textContent = labels[tc.priority] || 'Medium';

    const titleEl = document.createElement('span');
    titleEl.className = 'tc-title';
    titleEl.textContent = tc.title;

    const removeBtn = document.createElement('button');
    removeBtn.className = 'tc-remove';
    removeBtn.title = 'Remove test case';
    removeBtn.textContent = '×';
    removeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      generatedTestCases.splice(idx, 1);
      renderTestCases(generatedTestCases);
    });

    header.appendChild(badge);
    header.appendChild(titleEl);
    header.appendChild(removeBtn);

    const steps = document.createElement('div');
    steps.className = 'tc-steps';

    tc.steps?.forEach(s => {
      const stepRow = document.createElement('div');
      stepRow.className = 'tc-step';
      stepRow.innerHTML = `
        <div>
          <div class="tc-step-label">ACTION</div>
          <div>${escHtml(s.action)}</div>
        </div>
        <div>
          <div class="tc-step-label">EXPECTED</div>
          <div>${escHtml(s.expected)}</div>
        </div>`;
      steps.appendChild(stepRow);
    });

    header.addEventListener('click', () => steps.classList.toggle('open'));

    item.appendChild(header);
    item.appendChild(steps);
    list.appendChild(item);
  });

  document.getElementById('tc-count').textContent =
    `${tcs.length} test case${tcs.length !== 1 ? 's' : ''} generated`;
}

function renderSuccess(result) {
  document.getElementById('success-plan-name').textContent = result.planName;
  document.getElementById('success-tc-count').textContent =
    `${result.testCaseIds?.length ?? 0} test cases created`;
  document.getElementById('success-link').href = result.planUrl;
  document.getElementById('success-link').textContent = 'Open Test Plan in Azure DevOps';
  document.getElementById('approve-note').textContent = 'Plan is currently DRAFT (Inactive). Activate it to make it visible to the team.';
}

// ── Screen management ──────────────────────────────────────────────────────────
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(`screen-${name}`)?.classList.add('active');
}

function setLoadingMessage(msg) {
  document.getElementById('loading-msg').textContent = msg;
}

function showError(msg) {
  const box = document.getElementById('error-box');
  box.textContent = msg;
  box.style.display = 'block';
  setTimeout(() => box.style.display = 'none', 8000);
}

// ── Utils ──────────────────────────────────────────────────────────────────────
async function apiFetch(path, method = 'GET', body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(API_BASE + path, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

function escHtml(str) {
  return (str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
