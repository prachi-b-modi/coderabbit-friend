#!/bin/bash

echo "🚀 Installing GPT-4 Vision OCR for Friend..."

# Check if we're in the Friend directory
if [ ! -f "package.json" ]; then
    echo "❌ Please run this script from the Friend directory"
    exit 1
fi

# Install OpenAI dependency
echo "📦 Installing OpenAI dependency..."
npm install openai@^4.20.1

if [ $? -eq 0 ]; then
    echo "✅ OpenAI dependency installed successfully"
else
    echo "❌ Failed to install OpenAI dependency"
    exit 1
fi

# Check if OPENAI_API_KEY is set
if [ -z "$OPENAI_API_KEY" ]; then
    echo ""
    echo "⚠️  OPENAI_API_KEY environment variable not set"
    echo ""
    echo "To enable GPT-4 Vision OCR, you need to:"
    echo "1. Get an OpenAI API key from https://platform.openai.com/api-keys"
    echo "2. Set the environment variable:"
    echo "   export OPENAI_API_KEY=\"your-api-key-here\""
    echo "3. Add it to your shell profile (~/.zshrc or ~/.bash_profile):"
    echo "   echo 'export OPENAI_API_KEY=\"your-api-key-here\"' >> ~/.zshrc"
    echo ""
    echo "💡 You can also create a .env file in the Friend directory with:"
    echo "   OPENAI_API_KEY=your-api-key-here"
    echo ""
else
    echo "✅ OPENAI_API_KEY environment variable is set"
fi

# Create screenshots directory if it doesn't exist
if [ ! -d "screenshots" ]; then
    echo "📁 Creating screenshots directory..."
    mkdir -p screenshots
    echo "✅ Screenshots directory created"
fi

echo ""
echo "🎉 GPT-4 Vision OCR setup complete!"
echo ""
echo "Features available:"
echo "• Spatial text extraction with layout preservation"
echo "• Context understanding and summarization"
echo "• UI element recognition"
echo "• Multi-language support"
echo ""
echo "To test the GPT-4 Vision OCR:"
echo "1. Add some test images to the screenshots/ directory"
echo "2. Run: node test_ocr_gpt.js"
echo ""
echo "The GPT-4 Vision OCR will automatically be used when:"
echo "• OPENAI_API_KEY is set"
echo "• You use @app tags in chat messages"
echo "• Auto Context (OCR) is enabled"
echo ""
