"""Build src/data/swayam_catalog.json from the official SWAYAM consolidated course list (xlsx).
Source: "Approved list of SWAYAM courses" linked on https://swayam.gov.in/explorer (one sheet per National Coordinator).
Usage: python scripts/buildSwayamCatalog.py [xlsx=src/raw/SWAYAM_July2026_consolidated_list.xlsx] [semester="July 2026"]
Columns are matched by header name (they differ slightly between sheets); values the sheet does not give are "NA"."""
import datetime as dt, json, re, sys
from collections import Counter
import openpyxl

XLSX = sys.argv[1] if len(sys.argv) > 1 else 'src/raw/SWAYAM_July2026_consolidated_list.xlsx'
SEMESTER = sys.argv[2] if len(sys.argv) > 2 else 'July 2026'
OUT = 'src/data/swayam_catalog.json'

# canonical field -> header patterns (lower-cased, whitespace-collapsed)
FIELDS = {
    'course_type': [r'^course type$'], 'title': [r'^course title$'], 'discipline': [r'^discipline$'],
    'instructors': [r'^course coordinator name$'], 'start_date': [r'^start date$'], 'end_date': [r'^end date$'],
    'host_institute': [r'^host university/institute$'], 'level_raw': [r'^course level$'], 'ncrf_level': [r'^ncrf level$'],
    'weeks': [r'^duration'], 'credits': [r'credits$'], 'programs_aligned': [r'^program aligned$'],
    'industry_sectors': [r'^industry sector'], 'instruction_language': [r'^instruction(al)? language$'],
    'assessment_language': [r'^language_used_for_assessment$'], 'url': [r'preview url$'],
}
hnorm = lambda h: re.sub(r'\s+', ' ', str(h or '')).strip().lower()
def text(v):
    if v is None: return 'NA'
    if isinstance(v, float) and v.is_integer(): v = int(v)
    s = re.sub(r'\s+', ' ', str(v)).strip()
    return s if s and s.upper() not in ('N/A', 'NA', '-') else 'NA'
def number(v):
    if isinstance(v, (int, float)): return int(v) if float(v).is_integer() else float(v)
    m = re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*', str(v or ''))
    return number(float(m.group(1))) if m else 'NA'
def date(v):
    if isinstance(v, dt.datetime): return v.date().isoformat()
    s = text(v)
    m = re.fullmatch(r'(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})', s)   # sheet strings are DD-MM-YYYY
    if m:
        try: return dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1))).isoformat()
        except ValueError: pass
    return s
def levels(s):
    out = []
    for p in re.split(r'[,/]', s):
        p = p.strip().upper()
        if p in ('UG', 'PG', 'CERTIFICATE', 'DIPLOMA', 'SCHOOL') and p not in out: out.append(p)
    return out or 'NA'
def swayam_id(url):
    m = re.search(r'/([a-z]{3}\d{2}_[a-z]{2}\d+)(?:/preview)?/?$', url)
    return m.group(1) if m else 'NA'

wb = openpyxl.load_workbook(XLSX, read_only=True, data_only=True)
courses, stats, problems = [], Counter(), []
for ws in wb.worksheets:
    if ws.title.strip().lower() == 'summary': continue
    coord = ws.title.strip()
    rows = [r for r in ws.iter_rows(values_only=True) if any(c not in (None, '') for c in r)]
    hi = next(i for i, r in enumerate(rows) if any(hnorm(c) == 'course title' for c in r))
    head = [hnorm(c) for c in rows[hi]]
    col = {}
    for f, pats in FIELDS.items():
        idx = [i for i, h in enumerate(head) if any(re.search(p, h) for p in pats)]
        if idx: col[f] = idx[0]
    for r in rows[hi + 1:]:
        g = lambda f: r[col[f]] if f in col and col[f] < len(r) else None
        title = text(g('title'))
        if title == 'NA': problems.append((coord, 'row without title', r[:3])); continue
        url = text(g('url')).replace('.in//', '.in/')
        rec = {
            'swayam_id': swayam_id(url), 'national_coordinator': coord, 'is_nptel': coord.upper() == 'NPTEL',
            'semester': SEMESTER, 'course_type': text(g('course_type')), 'title': title, 'discipline': text(g('discipline')),
            'instructors': text(g('instructors')), 'host_institute': text(g('host_institute')),
            'level': levels(text(g('level_raw'))), 'level_raw': text(g('level_raw')), 'ncrf_level': text(g('ncrf_level')),
            'weeks': number(g('weeks')), 'credits': number(g('credits')),
            'start_date': date(g('start_date')), 'end_date': date(g('end_date')),
            'programs_aligned': text(g('programs_aligned')), 'industry_sectors': text(g('industry_sectors')),
            'instruction_language': text(g('instruction_language')), 'assessment_language': text(g('assessment_language')),
            'url': url,
        }
        # Some rows carry the NCrF level in the duration column (e.g. 4.5 "weeks" with NCrF 4.5): keep it, but don't trust it.
        if isinstance(rec['weeks'], float) and str(rec['weeks']) in [x.strip() for x in rec['ncrf_level'].split(',')]:
            rec['data_flags'] = ['weeks_value_equals_ncrf_level']; rec['weeks_in_sheet'] = rec['weeks']; rec['weeks'] = 'NA'
        if rec['weeks'] == 'NA' and text(g('weeks')) != 'NA':   # e.g. "8 Weeks (Rerun) + 4 Weeks (New)": keep the text as given
            rec['data_flags'] = ['weeks_not_a_number']; rec['weeks_in_sheet'] = text(g('weeks'))
        if rec['swayam_id'] == 'NA': problems.append((coord, 'no course id in URL', title, url))
        courses.append(rec); stats[coord] += 1
dup = [k for k, v in Counter(c['swayam_id'] for c in courses if c['swayam_id'] != 'NA').items() if v > 1]
for d in dup: problems.append(('ALL', 'duplicate swayam_id', d))
json.dump({'generated_by': 'scripts/buildSwayamCatalog.py', 'semester': SEMESTER,
           'source': {'file': XLSX.replace('\\', '/'), 'listing_page': 'https://swayam.gov.in/explorer',
                      'note': 'Official approved course list; provisional and may be updated by SWAYAM.'},
           'stats': dict(stats, total=len(courses)), 'courses': courses},
          open(OUT, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
print(dict(stats), 'total', len(courses))
for p in problems: print('PROBLEM:', *p)
