# GPT-4 Vision OCR Integration

This document describes the GPT-4 Vision OCR integration for Friend, which provides advanced text extraction with spatial awareness and context understanding.

## Features

### 🔍 Advanced OCR Capabilities
- **Spatial Text Extraction**: Preserves layout, positioning, and structure of text elements
- **Context Understanding**: Provides summaries and identifies application types
- **UI Element Recognition**: Recognizes buttons, menus, and interface components
- **Multi-language Support**: Works with text in multiple languages
- **Layout Preservation**: Maintains the original spatial arrangement of text

### 🎯 Smart Integration
- **App-Specific OCR**: Optimized extraction for different application types (Mail, Calendar, Terminal, etc.)
- **Automatic Fallback**: Falls back to traditional OCR if GPT-4 Vision is unavailable
- **Batch Processing**: Can process multiple images simultaneously
- **Rate Limiting**: Built-in delays to respect API limits

## Installation

### Quick Setup
```bash
cd Friend
chmod +x install_gpt_ocr.sh
./install_gpt_ocr.sh
```

### Manual Setup
1. Install the OpenAI dependency:
   ```bash
   npm install openai@^4.20.1
   ```

2. Set your OpenAI API key:
   ```bash
   export OPENAI_API_KEY="your-api-key-here"
   ```

3. Add to your shell profile for persistence:
   ```bash
   echo 'export OPENAI_API_KEY="your-api-key-here"' >> ~/.zshrc
   ```

## Usage

### 1. Automatic Integration
GPT-4 Vision OCR automatically activates when:
- `OPENAI_API_KEY` environment variable is set
- You use `@app` tags in chat messages
- Auto Context (OCR) is enabled in Friend

### 2. App-Specific OCR
Use `@app` tags to capture text from specific applications:
```
@chrome What's on this webpage?
@mail Summarize my latest emails
@terminal What command is running?
```

### 3. Testing
Test the GPT-4 Vision OCR functionality:
```bash
# Add test images to screenshots/ directory
node test_ocr_gpt.js
```

## API Reference

### VisionOCR Class Methods

#### `performOCR(imagePath, options)`
Performs OCR on a single image with GPT-4 Vision.

**Parameters:**
- `imagePath` (string): Path to the image file
- `options` (object): Configuration options
  - `focusOnText` (boolean): Prioritize text extraction
  - `preserveLayout` (boolean): Maintain spatial layout
  - `includeUI` (boolean): Include UI elements in description
  - `maxTokens` (number): Maximum response tokens (default: 1000)

**Returns:**
```javascript
{
  success: true,
  text: "Extracted text content",
  summary: "Brief description of the image",
  context: "Application/interface type",
  fullResponse: "Complete GPT-4 response",
  timestamp: 1234567890,
  source: "GPT-4 Vision"
}
```

#### `performAppOCR(imagePath, appName)`
Performs app-specific OCR with optimized settings.

**Parameters:**
- `imagePath` (string): Path to the image file
- `appName` (string): Name of the application

#### `performBatchOCR(imagePaths, options)`
Processes multiple images with rate limiting.

**Parameters:**
- `imagePaths` (array): Array of image file paths
- `options` (object): Configuration options

#### `getCapabilities()`
Returns information about OCR capabilities and limitations.

## Configuration

### Environment Variables
- `OPENAI_API_KEY`: Your OpenAI API key (required)
- `PYTHON_PATH`: Custom Python path (optional)

### App-Specific Settings
The system automatically optimizes OCR settings based on application type:

- **Mail/Gmail**: Includes UI elements and preserves layout
- **Calendar**: Focuses on layout preservation
- **Terminal**: Prioritizes text extraction
- **Default**: Balanced approach with spatial awareness

## Error Handling

### Common Issues

1. **API Key Not Set**
   ```
   Error: GPT-4 Vision OCR not available - check OPENAI_API_KEY
   ```
   Solution: Set the `OPENAI_API_KEY` environment variable

2. **Rate Limiting**
   ```
   Error: Rate limit exceeded
   ```
   Solution: The system includes automatic delays, but you may need to wait

3. **Image Capture Failed**
   ```
   Error: Failed to capture window
   ```
   Solution: Ensure Screen Recording permissions are granted

### Fallback Behavior
If GPT-4 Vision OCR fails, the system automatically falls back to:
1. Traditional OCR (tesseract-based)
2. Error message with guidance

## Performance Considerations

### API Costs
- GPT-4 Vision API charges per request
- Image size affects processing time and cost
- Batch processing includes delays to manage rate limits

### Response Times
- Typical response: 2-5 seconds per image
- Larger images: 5-10 seconds
- Batch processing: +1 second delay between requests

### Image Requirements
- Supported formats: PNG, JPEG
- Recommended size: Under 20MB
- Optimal resolution: 1024x1024 to 2048x2048

## Integration Points

### IPC Handlers (Main Process)
- `vision-ocr-available`: Check if GPT-4 Vision is available
- `vision-ocr-capabilities`: Get capability information
- `vision-ocr-extract`: Extract text from image path
- `vision-ocr-extract-app`: Extract text from specific app
- `vision-ocr-extract-current`: Extract text from current window

### Frontend Integration
The GPT-4 Vision OCR integrates seamlessly with:
- Chat message processing
- Context management
- App-specific tagging (`@app` syntax)
- Auto Context (OCR) toggle

## Troubleshooting

### Debug Mode
Enable debug logging by setting:
```bash
export DEBUG=vision-ocr
```

### Test Commands
```bash
# Test API key
node -e "console.log(process.env.OPENAI_API_KEY ? 'API key set' : 'API key missing')"

# Test image processing
node test_ocr_gpt.js

# Test app capture
npm run dev  # Then use @app tags in chat
```

### Log Analysis
Check console output for:
- `✅ GPT-4 Vision OCR module loaded`
- `🔍 GPT-4 Vision OCR: filename.png`
- `✅ GPT-4 Vision OCR completed`

## Limitations

1. **Internet Required**: Requires active internet connection
2. **API Costs**: Each request incurs OpenAI API charges
3. **Rate Limits**: Subject to OpenAI's rate limiting
4. **Image Size**: Large images may timeout or fail
5. **Language**: Optimized for English, but supports other languages

## Future Enhancements

- [ ] Local model support (Ollama, etc.)
- [ ] Caching for repeated images
- [ ] Custom prompt templates
- [ ] OCR confidence scoring
- [ ] Structured data extraction
- [ ] Multi-modal context understanding

## Support

For issues related to GPT-4 Vision OCR:
1. Check the console logs for error messages
2. Verify your OpenAI API key is valid
3. Ensure you have sufficient API credits
4. Test with the provided test script

For OpenAI API issues, refer to the [OpenAI Documentation](https://platform.openai.com/docs).
