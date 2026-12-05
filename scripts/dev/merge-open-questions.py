#!/usr/bin/env python3
"""Resolve merge conflicts in knowledge/wiki/open-questions.md.

Both sides add rows to the numbered table, so a conflict is almost always "both sides appended rows". This keeps
our rows, then appends their rows renumbered after the highest number already present, skipping rows whose text we
already have.

Usage: scripts/dev/merge-open-questions.py knowledge/wiki/open-questions.md
"""
import re
import sys

ROW = re.compile(r"^\| (\d+) \|", re.M)
CONFLICT = re.compile(r"<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n", re.S)

path = sys.argv[1]
text = open(path, encoding="utf-8").read()
while (match := CONFLICT.search(text)) is not None:
    ours, theirs = match.group(1), match.group(2)
    rest = text[: match.start()] + ours + text[match.end() :]
    next_number = max(int(n) for n in ROW.findall(rest)) + 1
    added = []
    for line in theirs.splitlines(True):
        row = ROW.match(line)
        if row:
            body = line[row.end() :]
            if body in ours:
                continue
            line = f"| {next_number} |{body}"
            next_number += 1
        added.append(line)
    text = text[: match.start()] + ours + "".join(added) + text[match.end() :]
open(path, "w", encoding="utf-8").write(text)

numbers = ROW.findall(text)
duplicates = sorted({n for n in numbers if numbers.count(n) > 1})
print(f"rows: {len(numbers)}, last: {numbers[-1] if numbers else '-'}, duplicates: {duplicates or 'none'}")
sys.exit(1 if duplicates else 0)
