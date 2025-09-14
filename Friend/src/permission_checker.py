#!/usr/bin/env python3
import subprocess
import json
import sys

def check_accessibility_permissions():
    """Check if the app has accessibility permissions"""
    try:
        # Try to access System Events - this will fail if no permissions
        script = '''
        tell application "System Events"
            try
                set frontApp to name of first application process whose frontmost is true
                return "granted"
            on error errMsg
                if errMsg contains "not allowed assistive access" or errMsg contains "1002" then
                    return "denied"
                else
                    return "unknown"
                end if
            end try
        end tell
        '''
        
        result = subprocess.run(['osascript', '-e', script], 
                              capture_output=True, text=True, timeout=5)
        
        if result.returncode == 0:
            status = result.stdout.strip()
            return {
                "hasPermission": status == "granted",
                "status": status,
                "error": None
            }
        else:
            error_msg = result.stderr.strip()
            if "1002" in error_msg or "not allowed assistive access" in error_msg:
                return {
                    "hasPermission": False,
                    "status": "denied",
                    "error": "Accessibility permissions required"
                }
            else:
                return {
                    "hasPermission": False,
                    "status": "unknown",
                    "error": error_msg
                }
                
    except Exception as e:
        return {
            "hasPermission": False,
            "status": "error",
            "error": str(e)
        }

def request_accessibility_permissions():
    """Guide user to grant accessibility permissions"""
    instructions = {
        "title": "Accessibility Permissions Required",
        "message": "Friend needs accessibility permissions to capture selected text from other applications.",
        "steps": [
            "1. Open System Settings (or System Preferences on older macOS)",
            "2. Go to Privacy & Security → Accessibility",
            "3. Click the lock icon and enter your password",
            "4. Find 'Friend' or 'Electron' in the list",
            "5. Check the box next to it to enable permissions",
            "6. Restart Friend app if needed"
        ],
        "note": "This is required to read selected text from any application without using the clipboard."
    }
    return instructions

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "check":
        result = check_accessibility_permissions()
        print(json.dumps(result))
    elif len(sys.argv) > 1 and sys.argv[1] == "request":
        result = request_accessibility_permissions()
        print(json.dumps(result))
    else:
        # Default: check permissions
        result = check_accessibility_permissions()
        print(json.dumps(result))
