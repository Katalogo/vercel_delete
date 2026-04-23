/**
 * Vercel Bulk Deleter — Background Service Worker
 * 
 * Opens the side panel when the extension icon is clicked.
 */

// Open the side panel when the user clicks the extension icon
chrome.action.onClicked.addListener(async (tab) => {
  await chrome.sidePanel.open({ windowId: tab.windowId });
});

// Set the side panel to open on action click by default
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error(error));
