/**
 * Vercel Bulk Deleter — Side Panel Controller
 * 
 * Orchestrates the deletion flow: manages state, communicates with
 * content scripts via chrome.tabs.sendMessage, and updates the UI.
 * 
 * Navigation happens in the CURRENT ACTIVE TAB — no new tabs are created.
 */

// ============================================
// State
// ============================================
const state = {
  mode: 'manual',        // 'manual' | 'auto'
  baseUrl: '',
  projects: [],
  currentIndex: 0,
  currentStep: 0,        // 0-based index into STEPS
  tabId: null,
  running: false,
  aborted: false,
  results: [],           // { name, status: 'deleted'|'skipped'|'failed', error? }
  autoDelay: 1500,       // ms between auto steps
};

const STEPS = [
  'navigate',
  'click_delete_button',
  'fill_project_name',
  'fill_confirmation',
  'confirm_delete',
];

// ============================================
// DOM References
// ============================================
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const dom = {
  // Config
  configSection: $('#config-section'),
  baseUrl: $('#base-url'),
  projectNames: $('#project-names'),
  modeManual: $('#mode-manual'),
  modeAuto: $('#mode-auto'),
  modeHint: $('#mode-hint'),
  btnStart: $('#btn-start'),
  // Progress
  progressSection: $('#progress-section'),
  progressCount: $('#progress-count'),
  progressBar: $('#progress-bar'),
  currentProjectName: $('#current-project-name'),
  currentUrl: $('#current-url'),
  stepsContainer: $('#steps-container'),
  logArea: $('#log-area'),
  btnClearLog: $('#btn-clear-log'),
  btnNext: $('#btn-next'),
  btnSkip: $('#btn-skip'),
  btnAbort: $('#btn-abort'),
  // Results
  resultsSection: $('#results-section'),
  statDeleted: $('#stat-deleted'),
  statSkipped: $('#stat-skipped'),
  statFailed: $('#stat-failed'),
  resultsList: $('#results-list'),
  btnReset: $('#btn-reset'),
};

// ============================================
// Initialization
// ============================================
document.addEventListener('DOMContentLoaded', () => {
  loadSavedConfig();
  bindEvents();
});

function loadSavedConfig() {
  chrome.storage.local.get(['baseUrl', 'projectNames', 'mode'], (data) => {
    if (data.baseUrl) dom.baseUrl.value = data.baseUrl;
    if (data.projectNames) dom.projectNames.value = data.projectNames;
    if (data.mode) setMode(data.mode);
  });
}

function saveConfig() {
  chrome.storage.local.set({
    baseUrl: dom.baseUrl.value.trim(),
    projectNames: dom.projectNames.value.trim(),
    mode: state.mode,
  });
}

function bindEvents() {
  // Mode toggle
  dom.modeManual.addEventListener('click', () => setMode('manual'));
  dom.modeAuto.addEventListener('click', () => setMode('auto'));

  // Start
  dom.btnStart.addEventListener('click', startDeletion);

  // Controls
  dom.btnNext.addEventListener('click', executeNextStep);
  dom.btnSkip.addEventListener('click', skipProject);
  dom.btnAbort.addEventListener('click', abortProcess);

  // Misc
  dom.btnClearLog.addEventListener('click', () => { dom.logArea.innerHTML = ''; });
  dom.btnReset.addEventListener('click', resetToConfig);
}

// ============================================
// Mode Management
// ============================================
function setMode(mode) {
  state.mode = mode;
  dom.modeManual.classList.toggle('active', mode === 'manual');
  dom.modeAuto.classList.toggle('active', mode === 'auto');
  dom.modeHint.textContent = mode === 'manual'
    ? 'Click "Next" to advance through each step'
    : 'All steps run automatically with a short delay';
}

// ============================================
// Get Current Active Tab
// ============================================
function getCurrentTab() {
  return new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!tabs || tabs.length === 0) {
        reject(new Error('No active tab found'));
        return;
      }
      resolve(tabs[0]);
    });
  });
}

// ============================================
// Start Deletion
// ============================================
async function startDeletion() {
  const baseUrl = dom.baseUrl.value.trim().replace(/\/+$/, '');
  const rawNames = dom.projectNames.value.trim();

  if (!baseUrl) {
    log('Base URL is required', 'error');
    dom.baseUrl.focus();
    return;
  }

  if (!rawNames) {
    log('At least one project name is required', 'error');
    dom.projectNames.focus();
    return;
  }

  const projects = rawNames
    .split('\n')
    .map(n => n.trim())
    .filter(n => n.length > 0);

  if (projects.length === 0) {
    log('No valid project names found', 'error');
    return;
  }

  // Get the current active tab — we'll navigate within it
  try {
    const currentTab = await getCurrentTab();
    state.tabId = currentTab.id;
    log(`Using current tab (id: ${state.tabId})`, 'info');
  } catch (err) {
    log(`Failed to get current tab: ${err.message}`, 'error');
    return;
  }

  // Save config
  state.baseUrl = baseUrl;
  state.projects = projects;
  state.currentIndex = 0;
  state.currentStep = 0;
  state.running = true;
  state.aborted = false;
  state.results = [];
  saveConfig();

  // Switch UI
  dom.configSection.classList.add('hidden');
  dom.progressSection.classList.remove('hidden');
  dom.resultsSection.classList.add('hidden');

  // Update controls visibility based on mode
  updateControlsForMode();

  log(`Starting deletion of ${projects.length} project(s)`, 'info');
  log(`Mode: ${state.mode === 'manual' ? 'Step-by-Step' : 'Fully Automated'}`, 'info');

  // Begin first project
  await beginProject();
}

function updateControlsForMode() {
  if (state.mode === 'auto') {
    dom.btnNext.style.display = 'none';
    dom.btnSkip.style.display = 'none';
  } else {
    dom.btnNext.style.display = '';
    dom.btnSkip.style.display = '';
  }
}

// ============================================
// Project Flow
// ============================================
async function beginProject() {
  if (state.aborted) return;

  if (state.currentIndex >= state.projects.length) {
    finishAll();
    return;
  }

  const project = state.projects[state.currentIndex];
  const url = `${state.baseUrl}/${project}/settings`;

  state.currentStep = 0;

  // Update UI
  updateProgress();
  dom.currentProjectName.textContent = project;
  dom.currentUrl.textContent = url;
  resetSteps();

  log(`━━━ Project ${state.currentIndex + 1}/${state.projects.length}: ${project} ━━━`, 'info');

  if (state.mode === 'auto') {
    await executeNextStep();
  } else {
    setStepActive(0);
    log('Ready — click "Next" to navigate to project settings', 'warn');
  }
}

// ============================================
// Step Execution
// ============================================
async function executeNextStep() {
  if (state.aborted || !state.running) return;

  const step = state.currentStep;
  const project = state.projects[state.currentIndex];
  const url = `${state.baseUrl}/${project}/settings`;

  dom.btnNext.disabled = true;

  try {
    switch (step) {
      case 0: // Navigate in current tab
        setStepActive(0);
        log(`Navigating to ${url}...`);
        await navigateCurrentTab(url);
        setStepCompleted(0);
        log('Page loaded successfully', 'success');
        break;

      case 1: // Click Delete Project button
        setStepActive(1);
        log('Looking for "Delete Project" button...');
        await sendContentAction('click_delete_button');
        setStepCompleted(1);
        log('Delete dialog opened', 'success');
        break;

      case 2: // Fill project name
        setStepActive(2);
        log(`Typing project name: "${project}"...`);
        await sendContentAction('fill_project_name', { projectName: project });
        setStepCompleted(2);
        log('Project name entered', 'success');
        break;

      case 3: // Fill confirmation
        setStepActive(3);
        log('Typing "delete my project"...');
        await sendContentAction('fill_confirmation');
        setStepCompleted(3);
        log('Confirmation text entered', 'success');
        break;

      case 4: // Confirm delete
        setStepActive(4);
        log('Clicking confirm delete button...');
        await sendContentAction('confirm_delete');
        setStepCompleted(4);
        log(`✓ Project "${project}" deleted!`, 'success');

        // Record result
        state.results.push({ name: project, status: 'deleted' });
        state.currentIndex++;
        state.currentStep = 0;

        updateProgress();

        // Small delay before next project
        if (state.currentIndex < state.projects.length) {
          log('Moving to next project...', 'info');
          await delay(1000);
          await beginProject();
        } else {
          finishAll();
        }
        return; // Don't increment step
    }

    state.currentStep++;

    if (state.mode === 'auto' && state.running && !state.aborted) {
      await delay(state.autoDelay);
      await executeNextStep();
    } else {
      dom.btnNext.disabled = false;
      if (state.currentStep < STEPS.length) {
        const nextLabels = [
          'Navigate to Settings',
          'Click Delete Project',
          'Fill Project Name',
          'Fill Confirmation',
          'Confirm Deletion'
        ];
        log(`Ready — click "Next" to: ${nextLabels[state.currentStep]}`, 'warn');
      }
    }
  } catch (err) {
    const errMsg = err.message || String(err);
    log(`Error: ${errMsg}`, 'error');
    setStepError(step);

    state.results.push({
      name: project,
      status: 'failed',
      error: errMsg,
    });

    if (state.mode === 'auto') {
      log(`Skipping "${project}" due to error, moving on...`, 'warn');
      state.currentIndex++;
      state.currentStep = 0;
      updateProgress();
      await delay(1000);
      await beginProject();
    } else {
      dom.btnNext.disabled = false;
      log('Fix the issue and click "Next" to retry, or "Skip" to move on', 'warn');
    }
  }
}

// ============================================
// Navigation — Current Tab Only
// ============================================
function navigateCurrentTab(url) {
  return new Promise(async (resolve, reject) => {
    try {
      // Re-acquire the current tab in case it changed
      const currentTab = await getCurrentTab();
      state.tabId = currentTab.id;

      chrome.tabs.update(state.tabId, { url }, (tab) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        waitForTabLoad(tab.id).then(resolve).catch(reject);
      });
    } catch (err) {
      reject(err);
    }
  });
}

function waitForTabLoad(tabId) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error('Page load timed out after 30s'));
    }, 30000);

    const listener = (id, changeInfo) => {
      if (id === tabId && changeInfo.status === 'complete') {
        clearTimeout(timeout);
        chrome.tabs.onUpdated.removeListener(listener);
        // Give the page a moment to fully render
        setTimeout(resolve, 1500);
      }
    };

    chrome.tabs.onUpdated.addListener(listener);
  });
}

// ============================================
// Content Script Communication
// ============================================
function sendContentAction(action, data = {}) {
  return new Promise((resolve, reject) => {
    if (!state.tabId) {
      reject(new Error('No active tab'));
      return;
    }

    // First, inject the content script
    chrome.scripting.executeScript(
      {
        target: { tabId: state.tabId },
        files: ['content.js'],
      },
      () => {
        if (chrome.runtime.lastError) {
          // Content script might already be injected, try sending anyway
        }

        // Now send the message
        chrome.tabs.sendMessage(
          state.tabId,
          { action, ...data },
          (response) => {
            if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
              return;
            }
            if (!response) {
              reject(new Error('No response from content script'));
              return;
            }
            if (response.success) {
              resolve(response);
            } else {
              reject(new Error(response.error || 'Unknown error'));
            }
          }
        );
      }
    );
  });
}

// ============================================
// Skip / Abort
// ============================================
function skipProject() {
  const project = state.projects[state.currentIndex];
  log(`Skipped "${project}"`, 'warn');
  state.results.push({ name: project, status: 'skipped' });
  state.currentIndex++;
  state.currentStep = 0;
  updateProgress();
  beginProject();
}

function abortProcess() {
  state.aborted = true;
  state.running = false;
  log('Process aborted by user', 'error');

  // Mark remaining as skipped
  for (let i = state.currentIndex; i < state.projects.length; i++) {
    if (!state.results.find(r => r.name === state.projects[i])) {
      state.results.push({ name: state.projects[i], status: 'skipped' });
    }
  }

  finishAll();
}

// ============================================
// UI Updates
// ============================================
function updateProgress() {
  const total = state.projects.length;
  const done = state.currentIndex;
  const pct = total > 0 ? (done / total) * 100 : 0;

  dom.progressCount.textContent = `${done} / ${total}`;
  dom.progressBar.style.width = `${pct}%`;
}

function resetSteps() {
  $$('.step').forEach(el => {
    el.classList.remove('active', 'completed', 'error');
  });
}

function setStepActive(index) {
  const steps = $$('.step');
  if (steps[index]) {
    steps[index].classList.remove('completed', 'error');
    steps[index].classList.add('active');
  }
}

function setStepCompleted(index) {
  const steps = $$('.step');
  if (steps[index]) {
    steps[index].classList.remove('active', 'error');
    steps[index].classList.add('completed');
  }
}

function setStepError(index) {
  const steps = $$('.step');
  if (steps[index]) {
    steps[index].classList.remove('active', 'completed');
    steps[index].classList.add('error');
  }
}

function log(message, type = '') {
  const now = new Date();
  const time = now.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const entry = document.createElement('div');
  entry.className = 'log-entry';
  entry.innerHTML = `
    <span class="log-time">${time}</span>
    <span class="log-msg ${type}">${escapeHtml(message)}</span>
  `;

  dom.logArea.appendChild(entry);
  dom.logArea.scrollTop = dom.logArea.scrollHeight;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ============================================
// Results Screen
// ============================================
function finishAll() {
  state.running = false;

  dom.progressSection.classList.add('hidden');
  dom.resultsSection.classList.remove('hidden');

  const deleted = state.results.filter(r => r.status === 'deleted').length;
  const skipped = state.results.filter(r => r.status === 'skipped').length;
  const failed = state.results.filter(r => r.status === 'failed').length;

  dom.statDeleted.textContent = deleted;
  dom.statSkipped.textContent = skipped;
  dom.statFailed.textContent = failed;

  dom.resultsList.innerHTML = '';
  state.results.forEach(r => {
    const icons = {
      deleted: { cls: 'success', sym: '✓' },
      skipped: { cls: 'skipped', sym: '—' },
      failed: { cls: 'failed', sym: '✕' },
    };
    const icon = icons[r.status];
    const item = document.createElement('div');
    item.className = 'result-item';
    item.innerHTML = `
      <div class="result-icon ${icon.cls}">${icon.sym}</div>
      <span class="result-name">${escapeHtml(r.name)}</span>
      <span class="result-status">${r.status}${r.error ? ': ' + escapeHtml(r.error) : ''}</span>
    `;
    dom.resultsList.appendChild(item);
  });
}

// ============================================
// Reset
// ============================================
function resetToConfig() {
  state.running = false;
  state.aborted = false;
  state.tabId = null;
  state.results = [];
  state.currentIndex = 0;
  state.currentStep = 0;

  dom.configSection.classList.remove('hidden');
  dom.progressSection.classList.add('hidden');
  dom.resultsSection.classList.add('hidden');
  dom.logArea.innerHTML = '';
  resetSteps();
}

// ============================================
// Utility
// ============================================
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
