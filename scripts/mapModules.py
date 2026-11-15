"""Map each syllabus module (courses.json -> syllabus.modules) to the best-matching NPTEL weeks/lectures
(src/data/nptel_outlines.json) among the candidate NPTEL courses of that course (src/data/nptel_mapping.json).
Output: src/data/nptel_module_mapping.json. Needs scikit-learn."""
import json, re
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
courses = {c['course_code']: c for c in json.load(open('src/data/courses.json', encoding='utf8'))}
mp = json.load(open('src/data/nptel_mapping.json', encoding='utf8'))['courses']
outl = json.load(open('src/data/nptel_outlines.json', encoding='utf8'))
ntitle = {}
for c in mp:
    for m in c['nptel_matches']:
        for i in m['nptel_ids']: ntitle[i] = m['title']
import sys
nptel = {n['id']: n for n in json.load(open(sys.argv[1], encoding='utf8'))['data']}
clean = lambda s: re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]', ' ', (s or '').lower()))
MIN = 0.22
# fit the vocabulary on every week entry so idf is meaningful
allweeks = [clean(w['topics']) for o in outl.values() for w in o['plan']]
vec = TfidfVectorizer(ngram_range=(1, 2), stop_words='english', sublinear_tf=True).fit(allweeks + [clean(m['topics'] + ' ' + (m['title'] or '')) for c in courses.values() for m in c['syllabus']['modules'] if isinstance(c['syllabus']['modules'], list)])
res, stats = [], {'modules': 0, 'mapped': 0}
for rec in mp:
    c = courses[rec['course_code']]; mods = c['syllabus']['modules']
    if not isinstance(mods, list) or rec['confidence'] == 'not_applicable': continue
    pool = list(dict.fromkeys([i for m in rec['nptel_matches'] for i in m['nptel_ids']] + rec.get('candidate_nptel_ids', [])))
    rows = [(i, w) for i in pool if i in outl for w in outl[i]['plan'] if w['topics']]
    entry = {'course_code': rec['course_code'], 'course_name': rec['course_name'], 'modules': [], 'nptel_courses_without_outline': [i for i in pool if i not in outl or not outl[i]['plan']][:0]}
    if not rows:
        res.append({**entry, 'modules': [{'index': m['index'], 'title': m['title'], 'matches': []} for m in mods]}); stats['modules'] += len(mods); continue
    W = vec.transform([clean(w['topics']) for _, w in rows])
    per_course = {}
    for m in mods:
        sims = cosine_similarity(vec.transform([clean((m['title'] or '') + ' ' + m['topics'])]), W)[0]
        picked, used = [], set()
        for j in np.argsort(-sims)[:15]:
            i, w = rows[j]
            if sims[j] < MIN or len(picked) == 4: break
            if (i, w['week']) in used: continue
            # at most 2 weeks per NPTEL course for one module, keeps results spread across courses
            if sum(1 for p in picked if p['nptel_id'] == i) >= 2: continue
            used.add((i, w['week']))
            picked.append({'nptel_id': i, 'nptel_title': re.sub(r'^NOC:', '', nptel[i]['title']).strip(), 'professor': nptel[i]['professor'], 'week': w['week'], 'topics': w['topics'][:300], 'score': round(float(sims[j]), 3)})
        for p in picked: per_course.setdefault(p['nptel_id'], set()).add(m['index'])
        entry['modules'].append({'index': m['index'], 'title': m['title'], 'matches': picked})
        stats['modules'] += 1; stats['mapped'] += bool(picked)
    ranked = sorted(per_course.items(), key=lambda kv: -len(kv[1]))
    entry['module_coverage'] = round(sum(1 for m in entry['modules'] if m['matches']) / len(mods), 2)
    entry['best_nptel_courses'] = [{'nptel_id': i, 'title': re.sub(r'^NOC:', '', nptel[i]['title']).strip(), 'professor': nptel[i]['professor'], 'modules_covered': sorted(s)} for i, s in ranked[:4]]
    del entry['nptel_courses_without_outline']
    res.append(entry)
json.dump({'generated_by': 'scripts/mapModules.py', 'min_score': MIN, 'stats': stats, 'courses': res}, open('src/data/nptel_module_mapping.json', 'w', encoding='utf8'), indent=1, ensure_ascii=False)
print(stats, len(res))
