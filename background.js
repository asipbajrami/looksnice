// Store selected element info and API key
let selectedElementInfo = null;
let apiKey = null;

// Load API key from storage
chrome.storage.sync.get(['openaiApiKey'], (result) => {
  if (result.openaiApiKey) {
    apiKey = result.openaiApiKey;
  }
});

// Listen for messages
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'elementSelected') {
    selectedElementInfo = request.elementInfo;
    sendResponse({ success: true });
  } else if (request.action === 'getElementInfo') {
    sendResponse({ elementInfo: selectedElementInfo });
  } else if (request.action === 'saveApiKey') {
    apiKey = request.apiKey;
    chrome.storage.sync.set({ openaiApiKey: apiKey }, () => {
      sendResponse({ success: true });
    });
    return true; // Keep channel open for async response
  } else if (request.action === 'getApiKey') {
    sendResponse({ apiKey: apiKey });
  } else if (request.action === 'generateDesign') {
    generateDesignWithOpenAI(request.prompt, request.elementInfo, request.screenshot)
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; // Keep channel open for async response
  } else if (request.action === 'captureScreenshot') {
    chrome.tabs.captureVisibleTab(null, { format: 'png', quality: 80 }, (dataUrl) => {
      sendResponse({ success: true, screenshot: dataUrl });
    });
    return true; // Keep channel open for async response
  }
});

// Optimize HTML/CSS for token efficiency (stay under 2000 tokens ~8000 chars)
function optimizeElementInfo(elementInfo) {
  const MAX_HTML_LENGTH = 1000;
  const MAX_TEXT_LENGTH = 500;
  
  // Truncate HTML intelligently
  let optimizedHTML = elementInfo.innerHTML || '';
  if (optimizedHTML.length > MAX_HTML_LENGTH) {
    // Keep opening tags and structure, truncate content
    optimizedHTML = optimizedHTML.substring(0, MAX_HTML_LENGTH) + '... [truncated]';
  }
  
  // Extract text content using regex (no DOM needed)
  let textContent = elementInfo.innerHTML || '';
  // Remove HTML tags
  textContent = textContent.replace(/<[^>]*>/g, ' ');
  // Remove extra whitespace
  textContent = textContent.replace(/\s+/g, ' ').trim();
  
  if (textContent.length > MAX_TEXT_LENGTH) {
    textContent = textContent.substring(0, MAX_TEXT_LENGTH) + '...';
  }
  
  // Only include most relevant CSS properties
  const relevantStyles = {
    // Colors & Backgrounds
    backgroundColor: elementInfo.computedStyle.backgroundColor,
    color: elementInfo.computedStyle.color,
    // Typography
    fontSize: elementInfo.computedStyle.fontSize,
    fontFamily: elementInfo.computedStyle.fontFamily,
    fontWeight: elementInfo.computedStyle.fontWeight,
    // Spacing
    padding: elementInfo.computedStyle.padding,
    margin: elementInfo.computedStyle.margin,
    // Border & Effects
    border: elementInfo.computedStyle.border,
    borderRadius: elementInfo.computedStyle.borderRadius,
    boxShadow: elementInfo.computedStyle.boxShadow,
    // Layout
    display: elementInfo.computedStyle.display,
    width: elementInfo.computedStyle.width,
    height: elementInfo.computedStyle.height
  };
  
  return {
    tagName: elementInfo.tagName,
    textContent: textContent,
    htmlStructure: `<${elementInfo.tagName}>${textContent}</${elementInfo.tagName}>`,
    styles: relevantStyles
  };
}

// Generate design with OpenAI
async function generateDesignWithOpenAI(userPrompt, elementInfo, screenshotData = null) {
  if (!apiKey) {
    return { success: false, error: 'API key not set. Please configure your OpenAI API key.' };
  }

  // Optimize element info to stay under token limits
  const optimized = optimizeElementInfo(elementInfo);

  const systemPrompt = `You are a professional web designer and CSS expert. Generate CSS styles based on the user's request.

Element: <${optimized.tagName}>
Text: "${optimized.textContent}"
Current styles: ${JSON.stringify(optimized.styles, null, 2)}

Return ONLY valid JSON:
{
  "styles": {
    "cssPropertyName": "value"
  },
  "explanation": "Brief description"
}

Rules:
- Use camelCase (backgroundColor not background-color)
- Specific values ("16px" not "larger")
- Only changed properties
- Valid CSS values as strings`;

  try {
    // Use GPT-5 with Responses API
    const model = 'gpt-5-mini';
    
    // Build input array for GPT-5 Responses API
    const input = [
      {
        role: 'system',
        content: [
          {
            type: 'input_text',
            text: systemPrompt
          }
        ]
      }
    ];
    
    // Add user prompt with optional screenshot
    if (screenshotData) {
      // GPT-5 format from cookbook: input_image with image_url
      const userContent = [
        {
          type: 'input_text',
          text: `Design request: ${userPrompt}\n\nPlease analyze the visual design in the screenshot and apply the requested changes while maintaining design consistency.`
        },
        {
          type: 'input_image',
          image_url: screenshotData,  // Full data URL: data:image/png;base64,...
          detail: 'auto'
        }
      ];
      
      input.push({
        role: 'user',
        content: userContent
      });
    } else {
      input.push({
        role: 'user',
        content: [
          {
            type: 'input_text',
            text: userPrompt
          }
        ]
      });
    }

    // Use GPT-5 Responses API endpoint
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: model,
        input: input
        // Note: max_completion_tokens not needed - GPT-5 manages this automatically
      })
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error?.message || 'OpenAI API request failed');
    }

    const data = await response.json();
    
    // Extract content from GPT-5 response
    let content = '';
    
    if (data.output_text) {
      content = data.output_text;
    } else if (data.output && Array.isArray(data.output)) {
      const lastOutput = data.output[data.output.length - 1];
      
      if (lastOutput && lastOutput.content && Array.isArray(lastOutput.content)) {
        const textContent = lastOutput.content.find(c => c.type === 'output_text' || c.type === 'text');
        if (textContent && textContent.text) {
          content = textContent.text;
        }
      } else if (lastOutput && lastOutput.text) {
        content = lastOutput.text;
      }
    } else if (typeof data.output === 'string') {
      content = data.output;
    } else if (data.text) {
      content = data.text;
    }
    
    if (!content || content.trim().length === 0) {
      console.error('Empty GPT-5 response. Available keys:', Object.keys(data));
      throw new Error('Empty response from GPT-5. Keys: ' + Object.keys(data).join(', '));
    }
    
    // Try to extract JSON from the response
    const trimmedContent = content.trim();
    let jsonMatch = trimmedContent.match(/\{[\s\S]*\}/);
    
    if (!jsonMatch) {
      console.error('Could not find JSON in response:', trimmedContent);
      throw new Error('Could not parse AI response as JSON. Response was: ' + trimmedContent.substring(0, 200));
    }
    
    try {
      const designData = JSON.parse(jsonMatch[0]);
      
      if (!designData.styles || typeof designData.styles !== 'object') {
        throw new Error('Invalid response format: missing or invalid styles object');
      }
      
      return {
        success: true,
        styles: designData.styles,
        explanation: designData.explanation || 'Design changes applied'
      };
    } catch (parseError) {
      console.error('JSON parse error:', parseError, 'Content:', jsonMatch[0]);
      throw new Error('Failed to parse design data: ' + parseError.message);
    }
  } catch (error) {
    console.error('OpenAI API Error:', error);
    return {
      success: false,
      error: error.message
    };
  }
}

