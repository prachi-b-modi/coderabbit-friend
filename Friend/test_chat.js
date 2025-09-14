// Test chat file for Inkeep API integration
// This will try multiple endpoint patterns to find the correct one

const INKEEP_CONFIG = {
  // Your actual values from the URL and dashboard
  tenant: "default",                    // From your URL
  project: "default",                   // From your URL  
  graph: "stlK43VWMgqs5LCySzfkH",      // From your URL - this is the "Friend" graph
  apiKey: "sk_qf8dD8BzZYjE.nFdDMl11cLZoF7v0_cS63vxWM8pJwF50tzttzoQ36Fg"
};

async function testInkeepChat(userMessage) {
  const body = JSON.stringify({
    "messages": [
      {
        "role": "system",
        "content": "You are a helpful assistant."
      },
      {
        "role": "user",
        "content": userMessage
      }
    ]
  });

  const url = "http://localhost:3003/api/chat";

  try {
    console.log('🚀 Sending request to:', url);
    console.log('Request body:', body);

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-inkeep-tenant-id": INKEEP_CONFIG.tenant,
        "x-inkeep-project-id": INKEEP_CONFIG.project,
        "x-inkeep-graph-id": INKEEP_CONFIG.graph
      },
      body
    });

    console.log('Response status:', response.status);
    console.log('Response headers:', Object.fromEntries(response.headers.entries()));

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`HTTP ${response.status}: ${errorText}`);
    }

    // Handle streaming response (Server-Sent Events format)
    const responseText = await response.text();
    console.log('Raw response:', responseText);

    // Parse streaming data (format: "data: {json}\n\ndata: {json}\n\n...")
    const lines = responseText.split('\n');
    const dataLines = lines.filter(line => line.startsWith('data: '));
    
    console.log('\n📡 Streaming response chunks:');
    let fullMessage = '';
    
    dataLines.forEach((line, index) => {
      try {
        const jsonStr = line.substring(6); // Remove "data: " prefix
        if (jsonStr.trim() && jsonStr !== '[DONE]') {
          const chunk = JSON.parse(jsonStr);
          console.log(`Chunk ${index + 1}:`, JSON.stringify(chunk, null, 2));
          
          // Extract content from Inkeep's text-delta chunks
          if (chunk.type === 'text-delta' && chunk.delta) {
            fullMessage += chunk.delta;
          }
        }
      } catch (e) {
        console.log(`Chunk ${index + 1} (raw):`, jsonStr);
      }
    });

    console.log('\n✅ Complete message:', `"${fullMessage}"`);
    return { fullMessage, rawResponse: responseText };

  } catch (error) {
    console.error('Error calling Inkeep API:', error);
    throw error;
  }
}

// Test function
async function runTest() {
  console.log('=== Inkeep API Test ===');
  console.log('Make sure to update INKEEP_CONFIG with your actual values!');
  console.log('');

  try {
    const result = await testInkeepChat("Hello, can you help me with a question?");
    console.log('✅ Test successful!');
    console.log('Response:', result);
  } catch (error) {
    console.log('❌ Test failed!');
    console.error('Error:', error.message);
  }
}

// Export for use in other files
module.exports = {
  testInkeepChat,
  INKEEP_CONFIG
};

// Run test if this file is executed directly
if (require.main === module) {
  runTest();
}
