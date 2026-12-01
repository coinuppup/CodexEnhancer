#!/usr/bin/env python3
import sys
from pathlib import Path

BASE_DIR = Path('/Users/coinupup/Documents/CodexEnhancer')
sys.path.insert(0, str(BASE_DIR))
import codex_patch

if __name__ == '__main__':
    codex_patch.restore()
