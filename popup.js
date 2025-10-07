// DOM Elements
const apiKeyInput = document.getElementById('apiKeyInput');
const saveApiKeyBtn = document.getElementById('saveApiKeyBtn');
const startSelectionBtn = document.getElementById('startSelectionBtn');
const selectAllBtn = document.getElementById('selectAllBtn');
const selectedElementInfo = document.getElementById('selectedElementInfo');
const elementTag = document.getElementById('elementTag');
const elementDetails = document.getElementById('elementDetails');
const clearSelectionBtn = document.getElementById('clearSelectionBtn');
const designPrompt = document.getElementById('designPrompt');
const useVisualRef = document.getElementById('useVisualRef');
const generateDesignBtn = document.getElementById('generateDesignBtn');
const activeChangesSection = document.getElementById('activeChangesSection');
const changesCount = document.getElementById('changesCount');
const revertBtn = document.getElementById('revertBtn');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');
const statusMessage = document.getElementById('statusMessage');
const loadingSpinner = document.getElementById('loadingSpinner');

// State
let currentElementInfo = null;
let modifiedElements = [];

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  loadApiKey();
  checkForSelectedElement();
  loadModifiedElements();
  
  // Clear selection button handler
  clearSelectionBtn.addEventListener('click', async () => {
    resetSelection();
    
    // Clear selection in content script
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      chrome.tabs.sendMessage(tab.id, { action: 'clearSelection' });
    } catch (error) {
      console.error('Error clearing selection:', error);
    }
    
    showStatus('Selection cleared - choose a new element', 'info');
  });
});

// Load API key from storage
function loadApiKey() {
  chrome.runtime.sendMessage({ action: 'getApiKey' }, (response) => {
    if (response && response.apiKey) {
      apiKeyInput.value = response.apiKey;
      apiKeyInput.type = 'password';
      
      // Check if key was previously validated
      chrome.storage.sync.get(['apiKeyValidated'], (result) => {
        if (result.apiKeyValidated) {
          hideApiKeySection();
        }
      });
    }
  });
}

// Hide API key section
function hideApiKeySection() {
  const apiKeySection = document.getElementById('apiKeySection');
  apiKeySection.style.display = 'none';
}

// Show API key section
function showApiKeySection() {
  const apiKeySection = document.getElementById('apiKeySection');
  apiKeySection.style.display = 'block';
}

// Save API key
saveApiKeyBtn.addEventListener('click', async () => {
  const apiKey = apiKeyInput.value.trim();
  
  if (!apiKey) {
    showStatus('Please enter an API key', 'error');
    return;
  }
  
  if (!apiKey.startsWith('sk-')) {
    showStatus('Invalid API key format', 'error');
    return;
  }
  
  // Show validating status
  saveApiKeyBtn.disabled = true;
  saveApiKeyBtn.textContent = 'Validating...';
  showStatus('Validating API key...', 'info');
  
  // Save the key first
  chrome.runtime.sendMessage({ 
    action: 'saveApiKey', 
    apiKey: apiKey 
  }, async (response) => {
    if (response && response.success) {
      // Test the API key with a simple request
      const isValid = await validateApiKey(apiKey);
      
      saveApiKeyBtn.disabled = false;
      saveApiKeyBtn.textContent = 'Save';
      
      if (isValid) {
        // Mark as validated and hide section
        chrome.storage.sync.set({ apiKeyValidated: true }, () => {
          showStatus('API key validated and saved successfully!', 'success');
          apiKeyInput.type = 'password';
          
          // Hide the API key section after 1 second
          setTimeout(() => {
            hideApiKeySection();
          }, 1000);
        });
      } else {
        // Invalid key - show error and keep section visible
        chrome.storage.sync.set({ apiKeyValidated: false });
        showStatus('API key is invalid. Please check and try again.', 'error');
        showApiKeySection();
      }
    } else {
      saveApiKeyBtn.disabled = false;
      saveApiKeyBtn.textContent = 'Save';
      showStatus('Failed to save API key', 'error');
    }
  });
});

// Validate API key by making a test request
async function validateApiKey(apiKey) {
  try {
    const response = await fetch('https://api.openai.com/v1/models', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`
      }
    });
    
    return response.ok;
  } catch (error) {
    console.error('API key validation error:', error);
    return false;
  }
}

// Start element selection
startSelectionBtn.addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    chrome.tabs.sendMessage(tab.id, { action: 'startSelection' }, (response) => {
      if (chrome.runtime.lastError) {
        showStatus('Please refresh the page and try again', 'error');
        return;
      }
      
      if (response && response.success) {
        startSelectionBtn.textContent = 'Selecting...';
        startSelectionBtn.disabled = true;
        startSelectionBtn.classList.add('selecting');
        showStatus('Hover and click any element on the page', 'info');
        
        // Check for selection after a delay
        setTimeout(checkForSelectedElement, 1000);
      }
    });
  } catch (error) {
    showStatus('Error: ' + error.message, 'error');
  }
});

// Select all page (body element)
selectAllBtn.addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    chrome.tabs.sendMessage(tab.id, { action: 'selectAllPage' }, (response) => {
      if (chrome.runtime.lastError) {
        showStatus('Please refresh the page and try again', 'error');
        return;
      }
      
      if (response && response.success) {
        currentElementInfo = response.elementInfo;
        displaySelectedElement(currentElementInfo);
        enablePromptSection();
        showStatus('Entire page selected', 'success');
      }
    });
  } catch (error) {
    showStatus('Error: ' + error.message, 'error');
  }
});

// Check if an element has been selected
function checkForSelectedElement() {
  chrome.runtime.sendMessage({ action: 'getElementInfo' }, (response) => {
    if (response && response.elementInfo) {
      currentElementInfo = response.elementInfo;
      displaySelectedElement(currentElementInfo);
      enablePromptSection();
    }
  });
}

// Display selected element info
function displaySelectedElement(elementInfo) {
  selectedElementInfo.style.display = 'block';
  elementTag.textContent = elementInfo.tagName;
  
  let details = '';
  if (elementInfo.id) details += `#${elementInfo.id}`;
  if (elementInfo.className) {
    const classes = elementInfo.className.split(' ').filter(c => c.trim());
    if (classes.length > 0) {
      details += (details ? ' ' : '') + `.${classes.join('.')}`;
    }
  }
  
  elementDetails.textContent = details || 'no identifiers';
  
  // Update button states
  startSelectionBtn.classList.remove('selecting');
  selectAllBtn.classList.remove('selecting');
  startSelectionBtn.disabled = false;
  selectAllBtn.disabled = false;
  startSelectionBtn.textContent = 'Select Element';
  selectAllBtn.textContent = 'Select All Page';
}

// Enable prompt section
function enablePromptSection() {
  generateDesignBtn.disabled = false;
}

// Generate design with AI and auto-apply
generateDesignBtn.addEventListener('click', async () => {
  const prompt = designPrompt.value.trim();
  
  if (!prompt) {
    showStatus('Please describe the design changes you want', 'error');
    return;
  }
  
  if (!currentElementInfo) {
    showStatus('Please select an element first', 'error');
    return;
  }
  
  // Check if API key is set
  chrome.runtime.sendMessage({ action: 'getApiKey' }, async (response) => {
    if (!response || !response.apiKey) {
      showStatus('Please set your OpenAI API key first', 'error');
      return;
    }
    
    // Show loading
    loadingSpinner.style.display = 'block';
    generateDesignBtn.disabled = true;
    statusMessage.style.display = 'none';
    
    try {
      let screenshotData = null;
      
      // Capture screenshot if visual reference is enabled
      if (useVisualRef.checked) {
        try {
          const screenshotResult = await new Promise((resolve) => {
            chrome.runtime.sendMessage({ action: 'captureScreenshot' }, resolve);
          });
          
          if (screenshotResult && screenshotResult.success) {
            screenshotData = screenshotResult.screenshot;
            showStatus('Screenshot captured, analyzing...', 'info');
          }
        } catch (error) {
          console.error('Screenshot capture failed:', error);
          // Continue without screenshot
        }
      }
      
      // Call background script to generate design
      chrome.runtime.sendMessage({
        action: 'generateDesign',
        prompt: prompt,
        elementInfo: currentElementInfo,
        screenshot: screenshotData
      }, async (result) => {
        loadingSpinner.style.display = 'none';
        generateDesignBtn.disabled = false;
        
        if (result && result.success) {
          // Auto-apply the changes
          await applyDesignChanges(result.styles, result.explanation);
        } else {
          const errorMsg = result?.error || 'Unknown error';
          showStatus('Error: ' + errorMsg, 'error');
          
          // If API key error, show the API key section again
          if (errorMsg.includes('API key') || errorMsg.includes('unauthorized') || errorMsg.includes('authentication')) {
            chrome.storage.sync.set({ apiKeyValidated: false });
            showApiKeySection();
            showStatus('API key issue detected. Please update your key.', 'error');
          }
        }
      });
    } catch (error) {
      loadingSpinner.style.display = 'none';
      generateDesignBtn.disabled = false;
      showStatus('Error: ' + error.message, 'error');
    }
  });
});

// Apply design changes automatically
async function applyDesignChanges(styles, explanation) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    chrome.tabs.sendMessage(tab.id, {
      action: 'applyStyles',
      styles: styles
    }, (response) => {
      if (response && response.success) {
        // Track the modification
        modifiedElements.push({
          timestamp: Date.now(),
          element: currentElementInfo.tagName,
          explanation: explanation
        });
        
        saveModifiedElements();
        updateChangesDisplay();
        
        showStatus('Design applied successfully', 'success');
        
        // Keep selection active - don't reset
        // User can prompt again on same element or manually clear
      } else {
        showStatus('Error applying styles: ' + (response?.error || 'Unknown error'), 'error');
      }
    });
  } catch (error) {
    showStatus('Error: ' + error.message, 'error');
  }
}

// Load modified elements from storage
function loadModifiedElements() {
  chrome.storage.local.get(['modifiedElements'], (result) => {
    if (result.modifiedElements) {
      modifiedElements = result.modifiedElements;
      updateChangesDisplay();
    }
  });
}

// Save modified elements to storage
function saveModifiedElements() {
  chrome.storage.local.set({ modifiedElements: modifiedElements });
}

// Update the changes display
function updateChangesDisplay() {
  if (modifiedElements.length > 0) {
    activeChangesSection.style.display = 'block';
    changesCount.textContent = `${modifiedElements.length} element${modifiedElements.length > 1 ? 's' : ''} modified`;
  } else {
    activeChangesSection.style.display = 'none';
  }
}

// Revert all changes
revertBtn.addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    chrome.tabs.sendMessage(tab.id, { action: 'revertAll' }, (response) => {
      if (response && response.success) {
        modifiedElements = [];
        saveModifiedElements();
        updateChangesDisplay();
        showStatus('All changes reverted', 'success');
      } else {
        showStatus('Error reverting changes', 'error');
      }
    });
  } catch (error) {
    showStatus('Error: ' + error.message, 'error');
  }
});

// Clear history and start new
clearHistoryBtn.addEventListener('click', async () => {
  modifiedElements = [];
  saveModifiedElements();
  updateChangesDisplay();
  resetSelection();
  
  // Clear selection in content script too
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    chrome.tabs.sendMessage(tab.id, { action: 'clearSelection' });
  } catch (error) {
    console.error('Error clearing selection:', error);
  }
  
  showStatus('History cleared', 'info');
});

// Reset selection for new element  
function resetSelection() {
  currentElementInfo = null;
  selectedElementInfo.style.display = 'none';
  generateDesignBtn.disabled = true;
  startSelectionBtn.disabled = false;
  selectAllBtn.disabled = false;
  startSelectionBtn.textContent = 'Select Element';
  selectAllBtn.textContent = 'Select All Page';
  startSelectionBtn.classList.remove('selected');
  selectAllBtn.classList.remove('selected');
  
  // Note: Don't clear designPrompt - let user refine if they want
  statusMessage.style.display = 'none';
}

// Show status message
function showStatus(message, type = 'info') {
  statusMessage.textContent = message;
  statusMessage.className = `status-message ${type}`;
  statusMessage.style.display = 'block';
  
  // Auto-hide after 5 seconds for success/info messages
  if (type === 'success' || type === 'info') {
    setTimeout(() => {
      statusMessage.style.display = 'none';
    }, 5000);
  }
}

// Listen for element selection updates
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'elementSelected') {
    checkForSelectedElement();
    sendResponse({ success: true });
  }
});
