"""Download NPTEL syllabus PDFs (archive.nptel.ac.in/content/syllabus_pdf/<id>.pdf) for every NPTEL id in
src/data/nptel_mapping.json and extract their week-wise plan into src/data/nptel_outlines.json.
Needs `pdftotext` (poppler). Usage: python scripts/extractNptelOutlines.py <cache_dir>"""
import json, os, re, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
cache = sys.argv[1]; os.makedirs(cache, exist_ok=True)
ids = sorted({i for c in json.load(open('src/data/nptel_mapping.json', encoding='utf8'))['courses'] for i in [j for m in c['nptel_matches'] for j in m['nptel_ids']] + c.get('candidate_nptel_ids', [])})
def fetch(i):
    p = f'{cache}/{i}.pdf'
    if not os.path.exists(p):
        try:
            req = urllib.request.Request(f'https://archive.nptel.ac.in/content/syllabus_pdf/{i}.pdf', headers={'User-Agent': 'Mozilla/5.0'})
            open(p, 'wb').write(urllib.request.urlopen(req, timeout=40).read())
        except Exception: return None
    return p
def text(p):
    if open(p, 'rb').read(4) != b'%PDF': return ''
    return subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True, text=True, encoding='utf8', errors='ignore').stdout
STOP = re.compile(r'^\s*(BOOKS|REFERENCES?|TEXT ?BOOKS?|ABOUT|INDUSTRY|INDUSTRIES|COURSE INSTRUCTOR|NPTEL|EXAM|PRE-?REQ|INTENDED|HOD|Prof\.? ?[A-Z]|Course Co-?ordinator|Books and)', re.I)
def parse(t):
    lines = t.splitlines()
    start = next((k for k, l in enumerate(lines) if re.match(r'\s*(COURSE PLAN|COURSE LAYOUT|COURSE CONTENTS?|SYLLABUS)\b', l, re.I)), None)
    if start is None: return None
    weeks, cur = [], None
    for l in lines[start + 1:]:
        s = l.strip()
        m = re.match(r'(?:Week|Module|Unit|Lecture)s?\s*(\d+)\s*[:\-–.]?\s*(.*)', s, re.I)
        if m:
            cur = {'week': int(m.group(1)), 'topics': m.group(2).strip()}; weeks.append(cur)
        elif not s: continue
        elif weeks and STOP.match(s) and len(s) < 60 and s.upper() == s or (weeks and re.match(r'\s*(BOOKS|REFERENCES)', s, re.I)): break
        elif cur: cur['topics'] = (cur['topics'] + ' ' + s).strip()
    if len(weeks) >= 3: return [w for w in weeks if w['topics']]
    body = ' '.join(x.strip() for x in lines[start + 1:start + 40] if x.strip())
    return [{'week': None, 'topics': body[:1500]}] if body else None
def outline(t):
    m = re.search(r'COURSE OUTLINE\s*:?\s*(.*?)(?:\n\s*\n\s*[A-Z][A-Z \-]{6,}:|\Z)', t, re.S)
    return re.sub(r'\s+', ' ', m.group(1)).strip()[:700] if m else ''
with ThreadPoolExecutor(8) as ex: paths = dict(zip(ids, ex.map(fetch, ids)))
out = {}
for i, p in paths.items():
    if not p: continue
    t = text(p)
    if not t.strip(): continue
    out[i] = {'plan': parse(t) or [], 'about': outline(t)}
json.dump(out, open('src/data/nptel_outlines.json', 'w', encoding='utf8'), indent=1, ensure_ascii=False)
n = sum(1 for v in out.values() if len(v['plan']) >= 3)
print(len(ids), 'ids;', len(out), 'pdfs;', n, 'with week-wise plan')
