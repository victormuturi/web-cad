
import sys

with open('backend/main.py', 'r') as f:
    lines = f.readlines()

in_triple = False
start_line = 0

for i, line in enumerate(lines):
    if '"""' in line:
        count = line.count('"""')
        for _ in range(count):
            if not in_triple:
                in_triple = True
                start_line = i + 1
            else:
                in_triple = False
                print(f"Triple quote pair: {start_line} - {i + 1}")

if in_triple:
    print(f"UNTERMINATED triple quote starting at line {start_line}")
