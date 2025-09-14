const fs = require("fs");
const OpenAI = require("openai").default;
const { app } = require('electron');
const path = require('path');

class VisionOCR {
    constructor() {
        this.openai = null;
        this.isEnabled = false;
        this.init();
    }

    init() {
        // Initialize OpenAI client if API key is available
        const apiKey = process.env.OPENAI_API_KEY;
        if (apiKey) {
            this.openai = new OpenAI({ apiKey });
            this.isEnabled = true;
            console.log('✅ GPT-4 Vision OCR initialized');
        } else {
            console.log('⚠️ OPENAI_API_KEY not found - GPT-4 Vision OCR disabled');
            console.log('💡 Set OPENAI_API_KEY environment variable to enable advanced OCR');
        }
    }

    isAvailable() {
        return this.isEnabled && this.openai !== null;
    }

    async performOCR(imagePath, options = {}) {
        if (!this.isAvailable()) {
            throw new Error('GPT-4 Vision OCR not available - check OPENAI_API_KEY');
        }

        try {
            console.log(`🔍 GPT-4 Vision OCR: ${path.basename(imagePath)}`);
            
            // Read and encode image
            const imageBuffer = fs.readFileSync(imagePath);
            const base64Image = imageBuffer.toString('base64');
            
            // Determine image type
            const ext = path.extname(imagePath).toLowerCase();
            const imageType = ext === '.png' ? 'png' : 'jpeg';
            
            // Customize prompt based on options
            const prompt = this.buildPrompt(options);
            
            const response = await this.openai.responses.create({
                model: "gpt-4.1-nano",
                input: [
                    {
                        role: "user",
                        content: [
                            { type: "input_text", text: prompt },
                            {
                                type: "input_image",
                                image_url: `data:image/${imageType};base64,${base64Image}`,
                            },
                        ],
                    },
                ],
            });

            const result = response.output_text;
            const parsed = this.parseResponse(result);
            
            console.log(`✅ GPT-4 Vision OCR completed (${parsed.ocrText.length} chars)`);
            
            return {
                success: true,
                text: parsed.ocrText,
                summary: parsed.summary,
                context: parsed.context,
                fullResponse: result,
                timestamp: Date.now(),
                source: 'GPT-4 Vision'
            };
            
        } catch (error) {
            console.error('❌ GPT-4 Vision OCR failed:', error.message);
            return {
                success: false,
                error: error.message,
                text: '',
                timestamp: Date.now(),
                source: 'GPT-4 Vision'
            };
        }
    }

    buildPrompt(options = {}) {
        const basePrompt = `Please perform OCR on this image and provide:
1. **OCR Text**: Extract ALL visible text with spatial awareness (preserve layout, positioning, and structure)
2. **Summary**: Brief description of what's shown in the image
3. **Context**: What type of application/interface this appears to be`;

        let customInstructions = '';
        
        if (options.focusOnText) {
            customInstructions += '\n- Focus primarily on extracting readable text content';
        }
        
        if (options.preserveLayout) {
            customInstructions += '\n- Maintain the spatial layout and structure of text elements';
        }
        
        if (options.includeUI) {
            customInstructions += '\n- Include UI elements, buttons, and interface components in the description';
        }

        const formatInstructions = `

Format your response as:
OCR_TEXT:
[extracted text here]

SUMMARY:
[brief summary here]

CONTEXT:
[application context here]`;

        return basePrompt + customInstructions + formatInstructions;
    }

    parseResponse(response) {
        // Parse the structured response
        const ocrMatch = response.match(/OCR_TEXT:\s*([\s\S]*?)(?=SUMMARY:|$)/);
        const summaryMatch = response.match(/SUMMARY:\s*([\s\S]*?)(?=CONTEXT:|$)/);
        const contextMatch = response.match(/CONTEXT:\s*([\s\S]*?)$/);
        
        return {
            ocrText: ocrMatch ? ocrMatch[1].trim() : response,
            summary: summaryMatch ? summaryMatch[1].trim() : '',
            context: contextMatch ? contextMatch[1].trim() : ''
        };
    }

    // Enhanced OCR for specific app contexts
    async performAppOCR(imagePath, appName) {
        const options = {
            focusOnText: true,
            preserveLayout: true,
            maxTokens: 1200
        };

        // Customize based on app type
        if (appName.toLowerCase().includes('mail') || appName.toLowerCase().includes('gmail')) {
            options.includeUI = true;
        } else if (appName.toLowerCase().includes('calendar')) {
            options.preserveLayout = true;
        } else if (appName.toLowerCase().includes('terminal')) {
            options.focusOnText = true;
        }

        const result = await this.performOCR(imagePath, options);
        
        if (result.success) {
            // Add app-specific context
            result.appName = appName;
            result.source = `GPT-4 Vision (${appName})`;
        }
        
        return result;
    }

    // Batch OCR for multiple images
    async performBatchOCR(imagePaths, options = {}) {
        const results = [];
        
        for (const imagePath of imagePaths) {
            try {
                const result = await this.performOCR(imagePath, options);
                results.push(result);
                
                // Add small delay to avoid rate limiting
                if (imagePaths.length > 1) {
                    await new Promise(resolve => setTimeout(resolve, 1000));
                }
            } catch (error) {
                results.push({
                    success: false,
                    error: error.message,
                    imagePath,
                    timestamp: Date.now()
                });
            }
        }
        
        return results;
    }

    // Get OCR capabilities info
    getCapabilities() {
        return {
            available: this.isAvailable(),
            model: 'gpt-4.1-nano',
            features: [
                'Spatial text extraction',
                'Context understanding',
                'UI element recognition',
                'Layout preservation',
                'Multi-language support'
            ],
            limitations: [
                'Requires internet connection',
                'API rate limits apply',
                'Costs per request'
            ]
        };
    }
}

// Export singleton instance
const visionOCR = new VisionOCR();
module.exports = visionOCR;
