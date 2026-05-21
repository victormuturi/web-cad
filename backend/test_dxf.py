import sys
import os
import io
import ezdxf

# Add current directory to sys.path to import local modules
sys.path.append(os.getcwd())

try:
    from backend.dwg_service import parse_dxf
except ImportError:
    # Handle running from inside backend dir or root
    sys.path.append(os.path.join(os.getcwd(), 'backend'))
    from backend.dwg_service import parse_dxf

def test_parse_simple_dxf():
    print("Creating minimal DXF...")
    doc = ezdxf.new()
    msp = doc.modelspace()
    msp.add_line((0, 0), (10, 10))
    msp.add_text("Test Text", dxfattribs={'height': 2.5, 'insert': (5, 5, 0)})
    
    # Export to bytes
    stream = io.StringIO()
    doc.write(stream)
    dxf_content = stream.getvalue().encode('utf-8')
    
    print(f"DXF Size: {len(dxf_content)} bytes")
    
    print("Parsing DXF...")
    try:
        result = parse_dxf(dxf_content)
        print("Parse Successful!")
        print("Keys:", result.keys())
        print("Entities Check:")
        entities = result.get('entities', [])
        print(f"Count: {len(entities)}")
        found_line = False
        found_text = False
        
        for e in entities:
             if e['type'] == 'LINE':
                 found_line = True
             elif e['type'] == 'cad_text':
                 found_text = True
                 print("Found Text:", e['text'])

        if found_line and found_text:
             print("TEST PASS: Line and Text entities found.")
        else:
             print(f"TEST FAIL: Line: {found_line}, Text: {found_text}")
            
    except Exception as e:
        print(f"TEST FAIL: Exception during parse: {e}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    test_parse_simple_dxf()
