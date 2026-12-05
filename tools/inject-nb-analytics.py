#!/usr/bin/env python3
"""Inline shared/nb-analytics.js into a page's index.html (or refresh an existing copy).
Goes near the top of <head> so the Google Analytics tag starts loading early.
Usage: python3 tools/inject-nb-analytics.py path/to/index.html [...]
Every page on the site gets it: the arcade, every game, Bored Games (and each board game) and the privacy page."""
import pathlib, re, sys
here = pathlib.Path(__file__).resolve().parent.parent
mod = (here / 'shared' / 'nb-analytics.js').read_text()
block = '<script id="nb-analytics">\n' + mod.rstrip() + '\n</script>\n'
for p in sys.argv[1:]:
    f = pathlib.Path(p); s = f.read_text()
    if '<script id="nb-analytics">' in s:
        s = re.sub(r'<script id="nb-analytics">.*?</script>\n', lambda m: block, s, count=1, flags=re.S)
    else:
        m = re.search(r'<meta charset[^>]*>\n?', s, re.I) or re.search(r'<head[^>]*>\n?', s, re.I)
        i = m.end()
        if not s[i - 1:i] == '\n': block_ = '\n' + block
        else: block_ = block
        s = s[:i] + block_ + s[i:]
    f.write_text(s); print('injected', p)
