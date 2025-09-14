#!/usr/bin/env python3
import sys
import subprocess
import json
import time

def get_selected_text_with_retry():
    """Get selected text with multiple retry attempts to handle timing issues"""
    max_attempts = 3
    base_delay = 0.1
    
    for attempt in range(max_attempts):
        try:
            # Small delay before each attempt to let selection stabilize
            if attempt > 0:
                time.sleep(base_delay * attempt)
            
            selected_text = get_selected_text_single_attempt()
            if selected_text and selected_text.strip():
                return selected_text
                
        except Exception as e:
            if attempt == max_attempts - 1:  # Last attempt
                raise e
            continue
    
    return ""

def get_selected_text_single_attempt():
    """Single attempt to get selected text using macOS Accessibility APIs"""
    try:
        # Faster, more focused script with reduced timeout
        script = '''
        tell application "System Events"
            set frontApp to name of first application process whose frontmost is true
            tell application process frontApp
                try
                    -- Method 1: Direct focused element (fastest)
                    set focusedElement to focused UI element
                    set selectedText to value of attribute "AXSelectedText" of focusedElement
                    if selectedText is not missing value and selectedText is not "" then
                        return selectedText
                    end if
                on error
                    -- Continue to next method
                end try
                
                try
                    -- Method 2: Text areas only (faster than entire contents)
                    set textElements to every UI element whose role is "AXTextArea" or role is "AXTextField"
                    repeat with elem in textElements
                        try
                            set selectedText to value of attribute "AXSelectedText" of elem
                            if selectedText is not missing value and selectedText is not "" then
                                return selectedText
                            end if
                        on error
                            -- Continue
                        end try
                    end repeat
                on error
                    -- Continue to next method
                end try
                
                try
                    -- Method 3: Web areas (for browsers)
                    set webAreas to every UI element whose role is "AXWebArea"
                    repeat with webArea in webAreas
                        try
                            set selectedText to value of attribute "AXSelectedText" of webArea
                            if selectedText is not missing value and selectedText is not "" then
                                return selectedText
                            end if
                        on error
                            -- Continue
                        end try
                    end repeat
                on error
                    -- Continue to fallback
                end try
                
                return ""
            end tell
        end tell
        '''
        
        # Reduced timeout for faster failure detection
        result = subprocess.run(['osascript', '-e', script], 
                              capture_output=True, text=True, timeout=3)
        
        if result.returncode == 0 and result.stdout.strip():
            selected_text = result.stdout.strip()
            if selected_text and selected_text != "":
                return selected_text
        
        # Quick clipboard fallback with immediate restore
        return get_clipboard_fallback()
        
    except subprocess.TimeoutExpired:
        # If AppleScript times out, try clipboard method
        return get_clipboard_fallback()
    except Exception as e:
        return ""

def get_clipboard_fallback():
    """Fast clipboard-based fallback with immediate restore"""
    try:
        # Detect active app for terminal-specific behavior
        try:
            active_app = get_active_app()
        except Exception:
            active_app = "Unknown App"

        # Get current clipboard quickly
        pb_read_script = 'the clipboard as string'
        original_clipboard = subprocess.run(['osascript', '-e', pb_read_script], 
                                          capture_output=True, text=True, timeout=1)
        original_content = original_clipboard.stdout.strip() if original_clipboard.returncode == 0 else ""
        
        # Copy selected text with minimal delay
        copy_script = '''
        tell application "System Events"
            keystroke "c" using command down
            delay 0.25
        end tell
        '''
        
        subprocess.run(['osascript', '-e', copy_script], 
                      capture_output=True, timeout=1)
        
        # Small delay for copy to complete
        time.sleep(0.3)
        
        # Get new clipboard content
        new_clipboard = subprocess.run(['osascript', '-e', pb_read_script], 
                                     capture_output=True, text=True, timeout=1)
        new_content = new_clipboard.stdout.strip() if new_clipboard.returncode == 0 else ""
        
        # Restore clipboard immediately if we got new content
        if new_content and (new_content != original_content or active_app in ["iTerm2", "iTerm", "Terminal"]):
            if original_content:
                restore_script = f'set the clipboard to "{original_content.replace('"', '\\"')}"'
                subprocess.run(['osascript', '-e', restore_script], 
                              capture_output=True, timeout=1)
            return new_content
        
        return ""
        
    except Exception:
        return ""

def get_active_app():
    """Get the name of the currently active application with timeout"""
    try:
        script = '''
        tell application "System Events"
            set frontApp to name of first application process whose frontmost is true
            return frontApp
        end tell
        '''
        result = subprocess.run(['osascript', '-e', script], 
                              capture_output=True, text=True, timeout=1)
        return result.stdout.strip() if result.returncode == 0 else "Unknown App"
    except:
        return "Unknown App"

def validate_selection_exists():
    """Quick check if any text is selected before attempting capture"""
    try:
        # Very fast check for selection existence
        script = '''
        tell application "System Events"
            tell application process (name of first application process whose frontmost is true)
                try
                    set focusedElement to focused UI element
                    set selectedText to value of attribute "AXSelectedText" of focusedElement
                    if selectedText is not missing value and selectedText is not "" then
                        return "true"
                    end if
                end try
                return "false"
            end tell
        end tell
        '''
        
        result = subprocess.run(['osascript', '-e', script], 
                              capture_output=True, text=True, timeout=1)
        return result.returncode == 0 and result.stdout.strip() == "true"
    except:
        return True  # Assume selection exists if we can't check

if __name__ == "__main__":
    try:
        # Always attempt to get selected text - don't rely on pre-validation
        # The validation was too strict and causing false negatives
        selected_text = get_selected_text_with_retry()
        active_app = get_active_app()
        
        result = {
            "text": selected_text,
            "source": active_app,
            "success": bool(selected_text and selected_text.strip())
        }
        
        print(json.dumps(result))
        
    except Exception as e:
        error_result = {
            "text": "",
            "source": get_active_app(),
            "success": False,
            "error": str(e)
        }
        print(json.dumps(error_result))
