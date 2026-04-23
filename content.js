/**
 * Vercel Bulk Deleter — Content Script
 * 
 * Runs in the context of the Vercel page. Receives messages from the popup
 * and performs DOM interactions: finding buttons, filling inputs, clicking.
 * 
 * Each action uses retry logic with exponential backoff to handle
 * dynamic page loading / React hydration delays.
 */

// Prevent duplicate listeners if script is injected multiple times
if (!window.__vercelBulkDeleterInjected) {
  window.__vercelBulkDeleterInjected = true;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    handleAction(message)
      .then(result => sendResponse(result))
      .catch(err => sendResponse({ success: false, error: err.message }));

    // Return true to indicate async response
    return true;
  });
}

// ============================================
// Action Router
// ============================================
async function handleAction(message) {
  const { action, projectName } = message;

  switch (action) {
    case 'click_delete_button':
      return await clickDeleteProjectButton();

    case 'fill_project_name':
      return await fillProjectName(projectName);

    case 'fill_confirmation':
      return await fillConfirmationText();

    case 'confirm_delete':
      return await clickConfirmDelete();

    default:
      throw new Error(`Unknown action: ${action}`);
  }
}

// ============================================
// Actions
// ============================================

/**
 * Step 1: Find and click the "Delete Project" button on the settings page.
 * This is typically a red/danger button at the bottom of the settings page.
 */
async function clickDeleteProjectButton() {
  // Scroll to bottom first where delete section usually lives
  window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  await delay(800);

  const deleteBtn = await waitForElement(() => {
    // Look for buttons containing "Delete Project" text
    const buttons = Array.from(document.querySelectorAll('button'));
    
    // Find the specific delete button — usually a danger/red button
    const btn = buttons.find(b => {
      const text = b.textContent.trim();
      return text === 'Delete Project' || text === 'Delete';
    });

    // Also try looking for a link/button in a danger card/section
    if (!btn) {
      // Try finding within a danger zone / delete section
      const dangerSections = document.querySelectorAll('[class*="danger"], [class*="delete"], [class*="destructive"]');
      for (const section of dangerSections) {
        const sectionBtn = section.querySelector('button');
        if (sectionBtn && /delete/i.test(sectionBtn.textContent)) {
          return sectionBtn;
        }
      }
    }

    return btn;
  }, 'Delete Project button', 10000);

  // Click it
  deleteBtn.click();

  // Wait for dialog/modal to appear
  await waitForElement(() => {
    return document.querySelector('[role="dialog"], [role="alertdialog"], [data-radix-dialog-content], dialog[open], [class*="modal"], [class*="dialog"], [class*="Modal"], [class*="Dialog"]');
  }, 'deletion dialog', 5000);

  await delay(500);

  return { success: true };
}

/**
 * Step 2: Fill in the project name in the first input of the deletion dialog.
 */
async function fillProjectName(projectName) {
  const dialog = await getDialog();
  const inputs = dialog.querySelectorAll('input[type="text"], input:not([type])');

  if (inputs.length < 1) {
    throw new Error('No input fields found in the deletion dialog');
  }

  const input = inputs[0];
  await simulateTyping(input, projectName);

  return { success: true };
}

/**
 * Step 3: Fill in "delete my project" in the second input (confirmation).
 */
async function fillConfirmationText() {
  const dialog = await getDialog();
  const inputs = dialog.querySelectorAll('input[type="text"], input:not([type])');

  if (inputs.length < 2) {
    throw new Error('Second input field not found in the deletion dialog');
  }

  const input = inputs[1];
  await simulateTyping(input, 'delete my project');

  return { success: true };
}

/**
 * Step 4: Click the confirm delete button inside the dialog.
 */
async function clickConfirmDelete() {
  const dialog = await getDialog();

  // Find the delete/confirm button in the dialog
  const buttons = Array.from(dialog.querySelectorAll('button'));
  
  const confirmBtn = buttons.find(b => {
    const text = b.textContent.trim().toLowerCase();
    return (
      text === 'delete' ||
      text === 'delete project' ||
      text === 'confirm' ||
      text.includes('delete') ||
      text.includes('confirm')
    );
  });

  if (!confirmBtn) {
    throw new Error('Confirm delete button not found in dialog');
  }

  if (confirmBtn.disabled) {
    throw new Error('Confirm button is still disabled — inputs may not be filled correctly');
  }

  confirmBtn.click();

  // Wait for dialog to close (indicating deletion started)
  await waitForCondition(() => {
    const d = document.querySelector('[role="dialog"], [role="alertdialog"], [data-radix-dialog-content], dialog[open], [class*="modal"]:not([class*="backdrop"]), [class*="Modal"]:not([class*="Backdrop"])');
    return !d; // dialog should disappear
  }, 'dialog to close', 15000);

  return { success: true };
}

// ============================================
// Helpers
// ============================================

/**
 * Get the currently open dialog/modal element.
 */
async function getDialog() {
  const dialog = await waitForElement(() => {
    return document.querySelector('[role="dialog"], [role="alertdialog"], [data-radix-dialog-content], dialog[open], [class*="modal"]:not([class*="backdrop"]):not([class*="overlay"]), [class*="Modal"]:not([class*="Backdrop"]):not([class*="Overlay"]), [class*="dialog"]:not([class*="backdrop"]):not([class*="overlay"]), [class*="Dialog"]:not([class*="Backdrop"]):not([class*="Overlay"])');
  }, 'dialog', 5000);

  return dialog;
}

/**
 * Simulate human-like typing into an input field.
 * Uses native input events to ensure React picks up the changes.
 */
async function simulateTyping(input, text) {
  // Focus the input
  input.focus();
  input.click();
  await delay(100);

  // Clear existing value using native setter
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value'
  ).set;

  nativeInputValueSetter.call(input, '');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await delay(50);

  // Type each character
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    
    // Update value using native setter (bypasses React's synthetic handler)
    nativeInputValueSetter.call(input, text.substring(0, i + 1));

    // Dispatch events that React listens to
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    // Small delay between characters for natural typing feel
    await delay(20 + Math.random() * 30);
  }

  // Final blur/change to trigger any onBlur validations
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await delay(100);
}

/**
 * Wait for an element to appear in the DOM.
 */
function waitForElement(finder, description, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const interval = 200;

    const check = () => {
      const el = finder();
      if (el) {
        resolve(el);
        return;
      }

      if (Date.now() - startTime > timeout) {
        reject(new Error(`Timed out waiting for ${description} (${timeout}ms)`));
        return;
      }

      setTimeout(check, interval);
    };

    check();
  });
}

/**
 * Wait for a condition to become true.
 */
function waitForCondition(condition, description, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const interval = 200;

    const check = () => {
      if (condition()) {
        resolve();
        return;
      }

      if (Date.now() - startTime > timeout) {
        reject(new Error(`Timed out waiting for ${description} (${timeout}ms)`));
        return;
      }

      setTimeout(check, interval);
    };

    check();
  });
}

/**
 * Delay helper.
 */
function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
