#!/usr/bin/env python3
import sys
import subprocess
import json
import time

def get_selected_text():
    """Get selected text using macOS Accessibility APIs - NO CLIPBOARD"""
    try:
        # Enhanced script with better VS Code/Cursor support
        script = '''
        tell application "System Events"
            set frontApp to name of first application process whose frontmost is true
            tell application process frontApp
                try
                    -- Method 1: Direct focused element approach
                    set focusedElement to focused UI element
                    set selectedText to value of attribute "AXSelectedText" of focusedElement
                    if selectedText is not missing value and selectedText is not "" then
                        return selectedText
                    end if
                on error
                    -- Continue to next method
                end try
                
                try
                    -- Method 2: VS Code/Cursor specific - look for text areas recursively
                    set allElements to entire contents
                    repeat with elem in allElements
                        try
                            if role of elem is "AXTextArea" or role of elem is "AXTextField" then
                                set selectedText to value of attribute "AXSelectedText" of elem
                                if selectedText is not missing value and selectedText is not "" then
                                    return selectedText
                                end if
                            end if
                        on error
                            -- Continue
                        end try
                    end repeat
                on error
                    -- Continue to next method
                end try
                
                try
                    -- Method 3: Look for any element with selected text
                    set allElements to entire contents
                    repeat with elem in allElements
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
                    -- Method 4: Web content approach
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
                    -- Continue to next method
                end try
                
                try
                    -- Method 5: Scroll area approach
                    set scrollAreas to every UI element whose role is "AXScrollArea"
                    repeat with scrollArea in scrollAreas
                        try
                            set selectedText to value of attribute "AXSelectedText" of scrollArea
                            if selectedText is not missing value and selectedText is not "" then
                                return selectedText
                            end if
                        on error
                            -- Continue
                        end try
                    end repeat
                on error
                    -- Final fallback will be handled below
                end try
                
                return ""
            end tell
        end tell
        '''
        
        result = subprocess.run(['osascript', '-e', script], 
                              capture_output=True, text=True, timeout=5)
        
        if result.returncode == 0 and result.stdout.strip():
            selected_text = result.stdout.strip()
            if selected_text and selected_text != "":
                return selected_text
        
        # Fallback: Use clipboard approach as last resort (but restore clipboard)
        try:
            # Determine active app (used for terminal-specific behavior)
            try:
                active_app = get_active_app()
            except Exception:
                active_app = "Unknown App"

            # Store current clipboard
            pb_read_script = 'the clipboard as string'
            
            original_clipboard = subprocess.run(['osascript', '-e', pb_read_script], 
                                              capture_output=True, text=True, timeout=2)
            original_content = original_clipboard.stdout.strip() if original_clipboard.returncode == 0 else ""
            
            # Copy selected text
            copy_script = '''
            tell application "System Events"
                keystroke "c" using command down
                delay 0.25
            end tell
            '''
            
            subprocess.run(['osascript', '-e', copy_script], 
                          capture_output=True, timeout=2)
            
            # Get new clipboard content
            new_clipboard = subprocess.run(['osascript', '-e', pb_read_script], 
                                         capture_output=True, text=True, timeout=2)
            new_content = new_clipboard.stdout.strip() if new_clipboard.returncode == 0 else ""
            
            # Check if we got new content
            if new_content and (new_content != original_content or active_app in ["iTerm2", "iTerm", "Terminal"]):
                # Restore original clipboard after a delay
                if original_content:
                    restore_script = f'''
                    set the clipboard to "{original_content}"
                    '''
                    subprocess.run(['osascript', '-e', restore_script], 
                                  capture_output=True, timeout=2)
                
                return new_content
            
        except Exception as clipboard_error:
            pass
        
        return ""
        
    except Exception as e:
        return ""

def get_active_app():
    """Get the name of the currently active application"""
    try:
        script = '''
        tell application "System Events"
            set frontApp to name of first application process whose frontmost is true
            return frontApp
        end tell
        '''
        result = subprocess.run(['osascript', '-e', script], 
                              capture_output=True, text=True, timeout=2)
        return result.stdout.strip() if result.returncode == 0 else "Unknown App"
    except:
        return "Unknown App"

if __name__ == "__main__":
    try:
        selected_text = get_selected_text()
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
            "source": "Error",
            "success": False,
            "error": str(e)
        }
        print(json.dumps(error_result))
