import sys
import os
import ezdxf

def create_complex_dxf():
    doc = ezdxf.new()
    msp = doc.modelspace()
    
    # Square
    msp.add_lwpolyline([(0, 0), (10, 0), (10, 10), (0, 10)], close=True, dxfattribs={'layer': 'Walls', 'color': 1}) # Red
    
    # Circle inside
    msp.add_circle((5, 5), 3, dxfattribs={'layer': 'Furniture', 'color': 4}) # Cyan
    
    # Arc
    msp.add_arc((15, 5), 3, 0, 180, dxfattribs={'layer': 'Doors', 'color': 3}) # Green
    
    # Text
    msp.add_text("Living Room", dxfattribs={'height': 1.0, 'color': 7, 'insert': (2, 5)}) # White
    msp.add_text("Entry", dxfattribs={'height': 1.0, 'color': 7, 'insert': (15, 2)})
    
    # Diagonal Line
    msp.add_line((-5, -5), (20, 20), dxfattribs={'layer': 'Dimensions', 'color': 6}) # Magenta

    filename = "complex_sample.dxf"
    doc.saveas(filename)
    print(f"Created {filename}")

if __name__ == "__main__":
    create_complex_dxf()
