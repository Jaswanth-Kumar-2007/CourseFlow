"""Split src/data/courses.json into one file per course: courses/<DEPT>/<COURSE_CODE>.json
DEPT = first two letters of the course code (CS, EC, ...). Each file holds the full course record plus
its NPTEL course/module mapping and SWAYAM mapping, so it is self-contained.
The big src/data/*.json files stay the source of truth (the app reads them); re-run this after regenerating them.
Usage: python scripts/splitCourses.py [out_dir=courses]"""
import json, os, re, shutil, sys, collections
out = sys.argv[1] if len(sys.argv) > 1 else 'courses'
load = lambda p: json.load(open(p, encoding='utf8'))
courses = load('src/data/courses.json')
key = lambda code, name: (re.sub(r'\s+', '', code).upper(), name.strip().lower())
def index(path, field):
    return {key(c['course_code'], c['course_name']): c for c in load(path)['courses']}
nm, mm, sm = index('src/data/nptel_mapping.json', 0), index('src/data/nptel_module_mapping.json', 0), index('src/data/swayam_mapping.json', 0)
codes = collections.Counter(re.sub(r'\s+', '', c['course_code']).upper() for c in courses)
if os.path.isdir(out): shutil.rmtree(out)
for c in courses:
    code = re.sub(r'\s+', '', c['course_code']).upper(); k = key(c['course_code'], c['course_name'])
    n, m, s = nm.get(k), mm.get(k), sm.get(k)
    rec = dict(c)
    rec['nptel'] = {'confidence': n['confidence'] if n else 'none', 'is_lab': n['is_lab'] if n else None,
                    'course_matches': n['nptel_matches'] if n else [],
                    'module_coverage': m.get('module_coverage') if m else None,
                    'best_nptel_courses': m.get('best_nptel_courses', []) if m else [],
                    'module_matches': m['modules'] if m else []}
    rec['swayam'] = {'confidence': s['confidence'] if s else 'none', 'matches': s['swayam_matches'] if s else []}
    fname = f"{code}.json" if codes[code] == 1 else f"{code}_{c['id']}.json"  # placeholder codes like LALXXX repeat
    d = os.path.join(out, code[:2]); os.makedirs(d, exist_ok=True)
    json.dump(rec, open(os.path.join(d, fname), 'w', encoding='utf8'), indent=2, ensure_ascii=False)
print(len(courses), 'files in', len(os.listdir(out)), 'departments')
