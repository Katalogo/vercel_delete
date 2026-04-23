/**
 * Vercel Bulk Deleter — Content Script
 * 
 * Runs in the context of the Vercel page. Receives messages from the popup
 * and performs DOM interactions: finding buttons, filling inputs, clicking.
 * 
 * Uses aggressive retry logic and broad selectors to handle Vercel's
 * React/Next.js dynamic rendering and CSS Module hashed class names.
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
 * This is typically at the bottom of the settings page in a danger section.
 */
async function clickDeleteProjectButton() {
  // Scroll to bottom first where delete section usually lives
  window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  await delay(1000);

  const deleteBtn = await waitForElement(() => {
    // Look for ALL buttons on the page
    const buttons = Array.from(document.querySelectorAll('button'));
    
    // Find buttons whose text content matches "Delete Project" (or close)
    for (const btn of buttons) {
      const text = btn.textContent.trim();
      if (/^Delete\s*Project$/i.test(text)) {
        return btn;
      }
    }

    // Fallback: any button with "Delete" in a danger-looking context
    for (const btn of buttons) {
      const text = btn.textContent.trim();
      if (/^Delete$/i.test(text)) {
        // Check if it's in a section that looks danger-ish
        const parent = btn.closest('section, div, article, form');
        if (parent) {
          const parentText = parent.textContent.toLowerCase();
          if (parentText.includes('delete project') || parentText.includes('danger')) {
            return btn;
          }
        }
      }
    }

    return null;
  }, '"Delete Project" button on settings page', 15000);

  // Click it
  deleteBtn.click();

  // Wait for any dialog/modal/overlay to appear
  await delay(1500);

  return { success: true };
}

/**
 * Step 2: Fill in the project name in the first input of the deletion dialog/modal.
 */
async function fillProjectName(projectName) {
  // Wait for inputs to appear — search the entire page for inputs inside
  // any dialog, modal, overlay, or portal container
  const input = await waitForElement(() => {
    return findDialogInputs()[0] || null;
  }, 'first input field in the deletion dialog', 10000);

  await simulateTyping(input, projectName);

  return { success: true };
}

/**
 * Step 3: Fill in "delete my project" in the second input (confirmation).
 */
async function fillConfirmationText() {
  const input = await waitForElement(() => {
    const inputs = findDialogInputs();
    return inputs.length >= 2 ? inputs[1] : null;
  }, 'second input field (confirmation) in the deletion dialog', 10000);

  await simulateTyping(input, 'delete my project');

  return { success: true };
}

/**
 * Step 4: Click the confirm delete button inside the dialog.
 */
async function clickConfirmDelete() {
  const confirmBtn = await waitForElement(() => {
    // Look for the delete/confirm button inside any dialog-like container
    const dialogEl = findDialogContainer();
    if (!dialogEl) return null;

    const buttons = Array.from(dialogEl.querySelectorAll('button'));
    
    // Look for the destructive/confirm button
    for (const btn of buttons) {
      const text = btn.textContent.trim().toLowerCase();
      if (text === 'delete' || text === 'delete project' || text === 'confirm') {
        return btn;
      }
    }

    // Broader match
    for (const btn of buttons) {
      const text = btn.textContent.trim().toLowerCase();
      if (text.includes('delete') && !btn.disabled) {
        return btn;
      }
    }

    return null;
  }, 'confirm delete button in dialog', 10000);

  if (confirmBtn.disabled) {
    throw new Error('Confirm button is still disabled — inputs may not be filled correctly');
  }

  confirmBtn.click();

  // Wait for dialog to close (indicating deletion started)
  await waitForCondition(() => {
    const d = findDialogContainer();
    return !d;
  }, 'dialog to close after deletion', 15000);

  return { success: true };
}

// ============================================
// Dialog & Input Finders
// ============================================

/**
 * Find the dialog/modal container element.
 * Vercel uses multiple patterns — try all of them.
 */
function findDialogContainer() {
  // Priority 1: Standard role-based dialogs
  let dialog = document.querySelector('[role="dialog"]');
  if (dialog) return dialog;

  dialog = document.querySelector('[role="alertdialog"]');
  if (dialog) return dialog;

  // Priority 2: Radix UI dialogs (Vercel uses Radix)
  dialog = document.querySelector('[data-radix-dialog-content]');
  if (dialog) return dialog;

  dialog = document.querySelector('[data-radix-alert-dialog-content]');
  if (dialog) return dialog;

  // Priority 3: Native HTML dialog
  dialog = document.querySelector('dialog[open]');
  if (dialog) return dialog;

  // Priority 4: React portal containers — look for elements with high z-index
  // that contain inputs (likely a modal)
  const portals = document.querySelectorAll('[data-portal], [data-radix-portal]');
  for (const portal of portals) {
    if (portal.querySelector('input')) {
      return portal;
    }
  }

  // Priority 5: Any overlay/modal looking element that has inputs inside
  const allElements = document.querySelectorAll('div[style*="z-index"], div[class*="overlay"], div[class*="Overlay"], div[class*="modal"], div[class*="Modal"], div[class*="dialog"], div[class*="Dialog"]');
  for (const el of allElements) {
    if (el.querySelector('input') && el.querySelector('button')) {
      return el;
    }
  }

  // Priority 6: Last resort — find any container that appeared recently with inputs
  // Look for elements that are fixed/absolute positioned (typical for modals)
  const fixedElements = document.querySelectorAll('div');
  for (const el of fixedElements) {
    const style = window.getComputedStyle(el);
    if (
      (style.position === 'fixed' || style.position === 'absolute') &&
      parseInt(style.zIndex) > 100 &&
      el.querySelector('input') &&
      el.querySelector('button')
    ) {
      return el;
    }
  }

  return null;
}

/**
 * Find all input fields inside the current dialog/modal.
 * Uses multiple strategies to locate inputs.
 */
function findDialogInputs() {
  // Strategy 1: Find dialog container first, then get inputs from it
  const dialog = findDialogContainer();
  if (dialog) {
    const inputs = Array.from(dialog.querySelectorAll('input'));
    // Filter out hidden/non-visible inputs
    const visibleInputs = inputs.filter(input => {
      const style = window.getComputedStyle(input);
      return style.display !== 'none' && 
             style.visibility !== 'hidden' && 
             input.offsetParent !== null &&
             input.type !== 'hidden';
    });
    if (visibleInputs.length > 0) return visibleInputs;
    // If no visible inputs found via style check, return all non-hidden type inputs
    const nonHiddenInputs = inputs.filter(i => i.type !== 'hidden');
    if (nonHiddenInputs.length > 0) return nonHiddenInputs;
  }

  // Strategy 2: Look for inputs in any Radix portal
  const portals = document.querySelectorAll('[data-portal], [data-radix-portal]');
  for (const portal of portals) {
    const inputs = Array.from(portal.querySelectorAll('input')).filter(i => i.type !== 'hidden');
    if (inputs.length > 0) return inputs;
  }

  // Strategy 3: Look for inputs inside any high z-index fixed container
  const allDivs = document.querySelectorAll('div');
  for (const div of allDivs) {
    const style = window.getComputedStyle(div);
    if (
      (style.position === 'fixed' || style.position === 'absolute') &&
      parseInt(style.zIndex) > 50
    ) {
      const inputs = Array.from(div.querySelectorAll('input')).filter(i => i.type !== 'hidden');
      if (inputs.length > 0) return inputs;
    }
  }

  return [];
}

// ============================================
// Input Simulation
// ============================================

/**
 * Simulate human-like typing into an input field.
 * Uses native input events to ensure React picks up the changes.
 */
async function simulateTyping(input, text) {
  // Focus the input
  input.focus();
  input.click();
  await delay(150);

  // Clear existing value using native setter
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype, 'value'
  ).set;

  nativeInputValueSetter.call(input, '');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await delay(100);

  // Type each character
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    
    // Fire keydown
    input.dispatchEvent(new KeyboardEvent('keydown', {
      key: char, code: `Key${char.toUpperCase()}`, bubbles: true
    }));

    // Update value using native setter (bypasses React's synthetic handler)
    nativeInputValueSetter.call(input, text.substring(0, i + 1));

    // Dispatch events that React listens to
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    // Fire keyup
    input.dispatchEvent(new KeyboardEvent('keyup', {
      key: char, code: `Key${char.toUpperCase()}`, bubbles: true
    }));

    // Small delay between characters for natural typing feel
    await delay(15 + Math.random() * 25);
  }

  // Final events to trigger any onBlur/onChange validations
  input.dispatchEvent(new Event('change', { bubbles: true }));
  input.dispatchEvent(new Event('blur', { bubbles: true }));
  await delay(200);
}

// ============================================
// Wait Utilities
// ============================================

/**
 * Wait for an element to appear in the DOM.
 */
function waitForElement(finder, description, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const startTime = Date.now();
    const interval = 300;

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
    const interval = 300;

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
