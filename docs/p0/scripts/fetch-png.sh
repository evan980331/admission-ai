#!/bin/bash
cd ~/workspace/admission-ai
while read -r p; do
  out=~/workspace/admission-ai-p0-work/png/$(echo "$p" | sed 's|data/research/p610/||; s|/|_|g')
  [ -s "$out" ] || git show "origin/main:$p" > "$out" 2>/dev/null
done < ~/workspace/admission-ai-p0-work/png-list.txt
ls ~/workspace/admission-ai-p0-work/png | wc -l
