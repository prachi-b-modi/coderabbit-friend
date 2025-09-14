const fs = require("fs");
const OpenAI = require("openai").default;
const path = require("path");

// Initialize OpenAI client with API key from environment
const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY
});

async function performGPTOCR(imagePath) {
    try {
        console.log(`🔍 Performing GPT-4 Vision OCR on: ${imagePath}`);
        
        // Read and encode image to base64
        const imageBuffer = fs.readFileSync(imagePath);
        const base64Image = imageBuffer.toString('base64');
        
        // Determine image type from file extension
        const imageType = imagePath.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
        
        console.log(`📸 Image encoded (${Math.round(imageBuffer.length / 1024)}KB)`);
        
        const response = await openai.responses.create({
            model: "gpt-4.1-nano",
            input: [
                {
                    role: "user",
                    content: [
                        { 
                            type: "input_text", 
                            text: `Please perform OCR on this image of any app or website and provide:
1. **OCR Text**: Extract ALL visible text with spatial awareness (preserve layout, positioning, and structure but remove useless sidebar info etc that is not relevant to the main content)
2. **Summary**: Brief description of what's shown in the image

Format your response as:
OCR_TEXT:
[extracted text here]

SUMMARY:
[brief summary here]

                        },
                        {
                            type: "input_image",
                            image_url: `data:image/${imageType};base64,${base64Image}`,
                        }
                    ]
                }
            ],
        });

        const result = response.output_text;
        console.log(`✅ GPT-4 Vision OCR completed`);
        
        // Parse the structured response
        const ocrMatch = result.match(/OCR_TEXT:\s*([\s\S]*?)(?=SUMMARY:|$)/);
        const summaryMatch = result.match(/SUMMARY:\s*([\s\S]*?)(?=CONTEXT:|$)/);
        const contextMatch = result.match(/CONTEXT:\s*([\s\S]*?)$/);
        
        const parsedResult = {
            ocrText: ocrMatch ? ocrMatch[1].trim() : '',
            summary: summaryMatch ? summaryMatch[1].trim() : '',
            context: contextMatch ? contextMatch[1].trim() : '',
            fullResponse: result,
            timestamp: Date.now()
        };
        
        return parsedResult;
        
    } catch (error) {
        console.error('❌ GPT-4 Vision OCR failed:', error.message);
        throw error;
    }
}

// Test function
async function testGPTOCR() {
    try {
        // Check if API key is available
        if (!process.env.OPENAI_API_KEY) {
            console.error('❌ OPENAI_API_KEY environment variable not set');
            console.log('💡 Set it with: export OPENAI_API_KEY="your-api-key-here"');
            process.exit(1);
        }
        
        // Look for test images in screenshots directory
        const screenshotsDir = path.join(__dirname, 'screenshots');
        
        if (!fs.existsSync(screenshotsDir)) {
            console.log('📁 Creating screenshots directory for test images...');
            fs.mkdirSync(screenshotsDir, { recursive: true });
            console.log('💡 Please add some test images to Friend/screenshots/ and run again');
            return;
        }
        
        const imageFiles = fs.readdirSync(screenshotsDir)
            .filter(file => /\.(jpg|jpeg|png)$/i.test(file));
        
        if (imageFiles.length === 0) {
            console.log('💡 No test images found in screenshots directory');
            console.log('📸 Please add some .jpg or .png files to Friend/screenshots/ for testing');
            return;
        }
        
        console.log(`🎯 Found ${imageFiles.length} test image(s)`);
        
        // Test with the first image
        const testImage = path.join(screenshotsDir, imageFiles[0]);
        console.log(`\n🧪 Testing with: ${imageFiles[0]}`);
        
        const result = await performGPTOCR(testImage);
        
        console.log('\n📋 === GPT-4 Vision OCR Results ===');
        console.log('\n🔤 OCR TEXT:');
        console.log(result.ocrText);
        console.log('\n📝 SUMMARY:');
        console.log(result.summary);
        console.log('\n🎯 CONTEXT:');
        console.log(result.context);
        console.log('\n📄 FULL RESPONSE:');
        console.log('---');
        console.log(result.fullResponse);
        console.log('---');
        
    } catch (error) {
        console.error('❌ Test failed:', error.message);
        process.exit(1);
    }
}

// Export for use in other modules
module.exports = { performGPTOCR };

// Run test if this file is executed directly
if (require.main === module) {
    testGPTOCR();
}
