"""Map IIT Bhilai courses (src/data/courses.json) to similar NPTEL courses.
Usage: python scripts/mapNptel.py <nptel courses.json> [out.json=src/data/nptel_mapping.json]
Scores = TF-IDF cosine of (course name x3 + syllabus) vs NPTEL title (word + char n-grams)."""
import json, re, sys
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
import numpy as np
cf = json.load(open('src/data/courses.json', encoding='utf8'))
OUT = sys.argv[2] if len(sys.argv) > 2 else 'src/data/nptel_mapping.json'
nptel = [n for n in json.load(open(sys.argv[1], encoding='utf8'))['data']]
clean = lambda s: re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]', ' ', (s or '').lower()))
def syl(c):
    s = c.get('syllabus') or {}
    return s.get('raw', '') if isinstance(s, dict) and s.get('raw') != 'NA' else ''
q = [clean((c['course_name'] + ' ') * 3 + syl(c)[:600]) for c in cf]
qn = [clean(c['course_name']) for c in cf]
t = [clean(n['title']) for n in nptel]
S = 0
for kw, qq in ((dict(analyzer='word', ngram_range=(1, 2), stop_words='english', sublinear_tf=True), q),
               (dict(analyzer='char_wb', ngram_range=(3, 5), sublinear_tf=True), qn)):
    v = TfidfVectorizer(**kw).fit(t + qq)
    S = S + cosine_similarity(v.transform(qq), v.transform(t))
S /= 2

SKIP = re.compile(r'\bthesis|candidacy|^(btech |minor |msc )?project|independent project|^national|^NCN|practices for comprehensive', re.I)
# manual corrections where text similarity picks the wrong course: code -> exact NPTEL titles
OVERRIDE = {
 'DSL201': ['Linear Algebra', 'Probability and Statistics'], 'DSL502': ['Linear Algebra', 'Probability and Statistics'],
 'CSL502': ['Discrete Mathematics'], 'ECL531': ['IC Technology'], 'ECL312': ['Digital System design with PLDs and FPGAs'],
 'MAL405': ['Ordinary Differential Equations'], 'MTP301': ['Theory Of Mechanisms'], 'MAL516': ['Applied Multivariate Statistical Modelling'],
 'MTL565': ['UAV Design - Part II'], 'DSL605': ['Natural Language Processing', 'Deep Learning'],
 'PHP011': ['Experimental Physics I'], 'PHP021': ['Experimental Physics - II'], 'PHP102': ['Experimental Physics I'], 'PHP511': ['Experimental Physics I'],
 'BML602': ['Immunology'], 'EVL501': ['Introduction to Hybrid and Electric Vehicles'], 'DSP505': [], 'DSP301': [], 'ECL5XX': [], 'MEP102': [], 'MML203': [], 'ECL532': [], 'MEL558': [], 'CSL522': [], 'DSL601': [], 'DSL507': [],
}
norm = lambda t: clean(t.replace('NOC:', ''))
by_title = {}
for n in nptel: by_title.setdefault(norm(n['title']), []).append(n)
def group(title_key, score):
    ns = by_title[title_key]
    return {'title': re.sub(r'\s+', ' ', ns[0]['title'].replace('NOC:', '')).strip(), 'score': score,
            'nptel_ids': [n['id'] for n in ns], 'professors': sorted({n['professor'] for n in ns if n['professor']}),
            'content_types': sorted({n['content_type'] for n in ns})}
out, stats = [], {'strong': 0, 'partial': 0, 'none': 0, 'skipped': 0}
for i, c in enumerate(cf):
    code, name = c['course_code'], c['course_name']
    rec = {'course_code': code, 'course_name': name, 'is_lab': bool(re.match(r'^[A-Z]{2}P', code.replace(' ', ''))), 'confidence': 'none', 'nptel_matches': []}
    if SKIP.search(name) or SKIP.search(code):
        rec['confidence'] = 'not_applicable'; stats['skipped'] += 1
    elif code in OVERRIDE:
        ms = [group(norm(t), None) for t in OVERRIDE[code] if norm(t) in by_title]
        rec['nptel_matches'], rec['confidence'] = ms, ('manual' if ms else 'none'); stats['partial' if ms else 'none'] += 1
    else:
        seen, ms = set(), []
        top = float(S[i].max())
        for j in np.argsort(-S[i])[:12]:
            k = norm(nptel[j]['title']); sc = float(S[i, j])
            if k in seen or sc < 0.35 or sc < top - 0.15: continue
            seen.add(k); ms.append(group(k, round(sc, 3)))
            if len(ms) == 3: break
        rec['nptel_matches'] = ms
        cand, seen2 = [], set()
        for j in np.argsort(-S[i])[:25]:
            k = norm(nptel[j]['title'])
            if k not in seen2 and S[i, j] >= 0.2: seen2.add(k); cand += [n['id'] for n in by_title[k]]
        rec['candidate_nptel_ids'] = cand[:20]  # wider pool used by mapModules.py
        rec['confidence'] = 'none' if not ms else 'strong' if ms[0]['score'] >= 0.5 else 'partial'
        stats[rec['confidence']] += 1
    out.append(rec)
json.dump({'generated_by': 'scripts/mapNptel.py', 'confidence_legend': {'strong': 'title/syllabus very similar', 'partial': 'related, verify before use', 'manual': 'hand-picked closest NPTEL courses', 'none': 'no similar NPTEL course found', 'not_applicable': 'thesis/project/candidacy etc.'},
           'stats': stats, 'courses': out}, open(OUT, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
print(stats, len(out))
