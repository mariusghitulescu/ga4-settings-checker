// Opens the side panel when the toolbar button is clicked. Everything else runs in the panel.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
