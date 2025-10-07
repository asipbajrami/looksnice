// Element selector state
let isSelectMode = false;
let hoveredElement = null;
let selectedElement = null;
let overlay = null;
let originalStyles = new Map();
let modifiedElementsList = [];

// Initialize overlay (always creates fresh with green/hover colors)
function createOverlay() {
  // Remove any existing overlay first
  if (overlay) {
    removeOverlay();
  }
  
  overlay = document.createElement('div');
  overlay.id = 'ai-design-overlay';
  overlay.style.cssText = `
    position: absolute;
    pointer-events: none;
    border: 3px solid #4CAF50;
    background-color: rgba(76, 175, 80, 0.15);
    z-index: 999999;
    transition: all 0.15s ease;
    box-shadow: 0 0 20px rgba(76, 175, 80, 0.4), inset 0 0 20px rgba(76, 175, 80, 0.1);
    display: none;
  `;
  document.body.appendChild(overlay);
  
  // Create label for overlay
  const label = document.createElement('div');
  label.id = 'ai-design-label';
  label.style.cssText = `
    position: absolute;
    background: #4CAF50;
    color: white;
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 600;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    border-radius: 4px;
    z-index: 9999999;
    pointer-events: none;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
    white-space: nowrap;
    display: none;
  `;
  document.body.appendChild(label);
  overlay.label = label;
}

// Remove overlay
function removeOverlay() {
  if (overlay && overlay.parentNode) {
    overlay.parentNode.removeChild(overlay);
    if (overlay.label && overlay.label.parentNode) {
      overlay.label.parentNode.removeChild(overlay.label);
    }
    overlay = null;
  }
}

// Highlight element (ensure green colors during hover)
function highlightElement(element) {
  if (!element || !overlay) return;
  
  const rect = element.getBoundingClientRect();
  
  // Ensure overlay has green (hover) colors
  overlay.style.borderColor = '#4CAF50';
  overlay.style.borderWidth = '3px';
  overlay.style.backgroundColor = 'rgba(76, 175, 80, 0.15)';
  overlay.style.boxShadow = '0 0 20px rgba(76, 175, 80, 0.4), inset 0 0 20px rgba(76, 175, 80, 0.1)';
  
  overlay.style.width = rect.width + 'px';
  overlay.style.height = rect.height + 'px';
  overlay.style.top = (rect.top + window.scrollY) + 'px';
  overlay.style.left = (rect.left + window.scrollX) + 'px';
  overlay.style.display = 'block';
  
  // Update label with green colors
  if (overlay.label) {
    const tagName = element.tagName.toLowerCase();
    const className = element.className ? `.${element.className.split(' ')[0]}` : '';
    const id = element.id ? `#${element.id}` : '';
    
    overlay.label.textContent = `${tagName}${id}${className}`;
    overlay.label.style.background = '#4CAF50';
    overlay.label.style.color = 'white';
    overlay.label.style.animation = 'none';
    overlay.label.style.display = 'block';
    overlay.label.style.top = (rect.top + window.scrollY - 28) + 'px';
    overlay.label.style.left = (rect.left + window.scrollX) + 'px';
  }
}

// Mouse move handler
function handleMouseMove(e) {
  if (!isSelectMode) return;
  
  hoveredElement = e.target;
  highlightElement(hoveredElement);
}

// Click handler
function handleClick(e) {
  if (!isSelectMode) return;
  
  e.preventDefault();
  e.stopPropagation();
  
  selectedElement = hoveredElement;
  
  // Store original styles
  if (selectedElement) {
    const computedStyle = window.getComputedStyle(selectedElement);
    const inlineStyle = selectedElement.getAttribute('style') || '';
    
    originalStyles.set(selectedElement, {
      inline: inlineStyle,
      computed: {
        backgroundColor: computedStyle.backgroundColor,
        color: computedStyle.color,
        fontSize: computedStyle.fontSize,
        fontFamily: computedStyle.fontFamily,
        fontWeight: computedStyle.fontWeight,
        padding: computedStyle.padding,
        margin: computedStyle.margin,
        border: computedStyle.border,
        borderRadius: computedStyle.borderRadius,
        boxShadow: computedStyle.boxShadow,
        width: computedStyle.width,
        height: computedStyle.height,
        display: computedStyle.display,
        flexDirection: computedStyle.flexDirection,
        justifyContent: computedStyle.justifyContent,
        alignItems: computedStyle.alignItems
      }
    });
    
    // Change to blue to indicate selection
    overlay.style.borderColor = '#2196F3';
    overlay.style.borderWidth = '4px';
    overlay.style.backgroundColor = 'rgba(33, 150, 243, 0.25)';
    overlay.style.boxShadow = '0 0 40px rgba(33, 150, 243, 0.7), inset 0 0 40px rgba(33, 150, 243, 0.25)';
    
    // Update label to show "SELECTED" in blue
    if (overlay.label) {
      overlay.label.textContent = '✓ SELECTED';
      overlay.label.style.background = '#2196F3';
      overlay.label.style.color = 'white';
      overlay.label.style.animation = 'pulse 1.5s ease-in-out 2';
    }
    
    // Keep overlay visible while selected (don't auto-remove)
    // Will be removed after generation
    
    // Get element info
    const elementInfo = {
      tagName: selectedElement.tagName.toLowerCase(),
      className: selectedElement.className,
      id: selectedElement.id,
      innerHTML: selectedElement.innerHTML,
      outerHTML: selectedElement.outerHTML,
      computedStyle: originalStyles.get(selectedElement).computed
    };
    
    // Send to background
    chrome.runtime.sendMessage({
      action: 'elementSelected',
      elementInfo: elementInfo
    });
  }
  
  stopSelectMode();
}

// Start selection mode
function startSelectMode() {
  isSelectMode = true;
  
  // Remove old overlay and create fresh one with green (hover) colors
  removeOverlay();
  createOverlay();
  
  document.addEventListener('mousemove', handleMouseMove, true);
  document.addEventListener('click', handleClick, true);
  document.body.style.cursor = 'crosshair';
}

// Stop selection mode
function stopSelectMode() {
  isSelectMode = false;
  document.removeEventListener('mousemove', handleMouseMove, true);
  document.removeEventListener('click', handleClick, true);
  document.body.style.cursor = '';
  
  // Don't remove overlay here - let selection handler decide
}

// Apply design changes
function applyDesignChanges(styles) {
  if (!selectedElement) return;
  
  try {
    // Store original inline style if not already stored
    if (!selectedElement.hasAttribute('data-original-style')) {
      const originalInlineStyle = selectedElement.getAttribute('style') || '';
      selectedElement.setAttribute('data-original-style', originalInlineStyle);
      
      // Track this element
      if (!modifiedElementsList.includes(selectedElement)) {
        modifiedElementsList.push(selectedElement);
      }
    }
    
    // Apply each style property
    Object.keys(styles).forEach(property => {
      selectedElement.style[property] = styles[property];
    });
    
    // Add a class to mark it as modified
    selectedElement.classList.add('ai-design-modified');
    
    // Remove overlay but KEEP selectedElement in memory
    // This allows the user to prompt again on the same element
    removeOverlay();
    
    return { success: true };
  } catch (error) {
    console.error('Error applying styles:', error);
    return { success: false, error: error.message };
  }
}

// Replace element HTML
function replaceElementHTML(html) {
  if (!selectedElement) return;
  
  try {
    selectedElement.outerHTML = html;
    return { success: true };
  } catch (error) {
    console.error('Error replacing HTML:', error);
    return { success: false, error: error.message };
  }
}

// Revert all changes
function revertAllChanges() {
  try {
    let revertedCount = 0;
    
    // Revert all tracked elements
    modifiedElementsList.forEach(element => {
      if (element && element.hasAttribute('data-original-style')) {
        const originalStyle = element.getAttribute('data-original-style');
        
        if (originalStyle) {
          element.setAttribute('style', originalStyle);
        } else {
          element.removeAttribute('style');
        }
        
        element.removeAttribute('data-original-style');
        element.classList.remove('ai-design-modified');
        revertedCount++;
      }
    });
    
    // Clear the list and selection
    modifiedElementsList = [];
    selectedElement = null;
    removeOverlay();
    
    return { success: true, count: revertedCount };
  } catch (error) {
    console.error('Error reverting changes:', error);
    return { success: false, error: error.message };
  }
}

// Select all page (body element)
function selectAllPage() {
  selectedElement = document.body;
  
  const computedStyle = window.getComputedStyle(selectedElement);
  
  const elementInfo = {
    tagName: 'body',
    className: selectedElement.className,
    id: selectedElement.id,
    innerHTML: selectedElement.innerHTML.substring(0, 1000),
    outerHTML: '<body>...</body>',
    computedStyle: {
      backgroundColor: computedStyle.backgroundColor,
      color: computedStyle.color,
      fontSize: computedStyle.fontSize,
      fontFamily: computedStyle.fontFamily,
      padding: computedStyle.padding,
      margin: computedStyle.margin,
      border: computedStyle.border,
      borderRadius: computedStyle.borderRadius,
      boxShadow: computedStyle.boxShadow,
      width: computedStyle.width,
      height: computedStyle.height,
      display: computedStyle.display
    }
  };
  
  // Send to background
  chrome.runtime.sendMessage({
    action: 'elementSelected',
    elementInfo: elementInfo
  });
  
  return { success: true, elementInfo: elementInfo };
}

// Listen for messages from popup/background
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  switch (request.action) {
    case 'startSelection':
      startSelectMode();
      sendResponse({ success: true });
      break;
      
    case 'stopSelection':
      stopSelectMode();
      removeOverlay();
      sendResponse({ success: true });
      break;
      
    case 'applyStyles':
      const styleResult = applyDesignChanges(request.styles);
      sendResponse(styleResult);
      break;
      
    case 'replaceHTML':
      const htmlResult = replaceElementHTML(request.html);
      sendResponse(htmlResult);
      break;
      
    case 'revertAll':
      const revertResult = revertAllChanges();
      sendResponse(revertResult);
      break;
      
    case 'selectAllPage':
      const selectAllResult = selectAllPage();
      sendResponse(selectAllResult);
      break;
      
    case 'getSelectedElement':
      if (selectedElement) {
        const computedStyle = window.getComputedStyle(selectedElement);
        sendResponse({
          success: true,
          element: {
            tagName: selectedElement.tagName.toLowerCase(),
            className: selectedElement.className,
            id: selectedElement.id,
            innerHTML: selectedElement.innerHTML,
            computedStyle: {
              backgroundColor: computedStyle.backgroundColor,
              color: computedStyle.color,
              fontSize: computedStyle.fontSize,
              fontFamily: computedStyle.fontFamily,
              padding: computedStyle.padding,
              margin: computedStyle.margin,
              border: computedStyle.border,
              borderRadius: computedStyle.borderRadius,
              boxShadow: computedStyle.boxShadow
            }
          }
        });
      } else {
        sendResponse({ success: false, error: 'No element selected' });
      }
      break;
      
    case 'clearSelection':
      selectedElement = null;
      removeOverlay();
      stopSelectMode(); // Also stop any active selection mode
      sendResponse({ success: true });
      break;
      
    default:
      sendResponse({ success: false, error: 'Unknown action' });
  }
  
  return true; // Keep channel open for async response
});

