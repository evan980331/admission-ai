#!/usr/bin/env python3
"""CLI wrapper; implementation in block_detect.py (importable name)."""
import os, runpy, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
runpy.run_module('block_detect', run_name='__main__')
