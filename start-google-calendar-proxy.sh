#!/bin/bash

# Start Google Calendar MCP Proxy
echo "Starting Google Calendar MCP Proxy on port 8081..."

mcp-proxy --port=8081 --host=127.0.0.1 --pass-environment \
  -e GOOGLE_OAUTH_CREDENTIALS "/Users/barathwajanandan/.cursor/gcp-oauth.keys.json" \
  -- npx @cocal/google-calendar-mcp

echo "Google Calendar MCP Proxy stopped."
