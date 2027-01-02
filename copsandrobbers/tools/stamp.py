#!/usr/bin/env python3
"""Give every js file a version tag in index.html (an import map), so browsers never mix old and new files.
Run before every push:  python3 copsandrobbers/tools/stamp.py      (--check: only say whether it's up to date)"""
import hashlib, json, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'index.html').read_text()
files = sorted(p for p in (root / 'js').rglob('*.js') if p.name not in ('main.js', 'three.min.js'))   # three never changes
# one tag for the whole set: if anything changed, everything is fetched together
tag = hashlib.sha1(b''.join(p.read_bytes() for p in files + [root / 'js/main.js'])).hexdigest()[:10]
imports = {'./' + str(p.relative_to(root)): './' + str(p.relative_to(root)) + '?v=' + tag for p in files}
new = re.sub(r'(<script type="importmap" id="vers">).*?(</script>)', lambda m: m[1] + json.dumps({'imports': imports}, separators=(',', ':')) + m[2], html, count=1, flags=re.S)
new = re.sub(r'(id="mainjs" src="js/main\.js)[^"]*"', r'\g<1>?v=' + tag + '"', new, count=1)
if '--check' in sys.argv: sys.exit(0 if new == html else 'index.html is out of date: run tools/stamp.py')
(root / 'index.html').write_text(new); print('stamped', tag, len(files) + 1, 'files')
