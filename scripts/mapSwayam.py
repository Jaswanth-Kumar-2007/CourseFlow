"""Map IIT Bhilai courses (src/data/courses.json) to similar SWAYAM courses (src/data/swayam_catalog.json).
Usage: python scripts/mapSwayam.py [out.json=src/data/swayam_mapping.json]
Same method and confidence labels as scripts/mapNptel.py: TF-IDF cosine of (course name x3 + syllabus) vs SWAYAM title
(word + char n-grams). NPTEL-run SWAYAM courses are left out here because src/data/nptel_mapping.json covers them."""
import json, re, sys
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
import numpy as np

OUT = sys.argv[1] if len(sys.argv) > 1 else 'src/data/swayam_mapping.json'
cf = json.load(open('src/data/courses.json', encoding='utf8'))
catalog = json.load(open('src/data/swayam_catalog.json', encoding='utf8'))
# Teacher-training / pedagogy courses are about teaching a subject, not the subject itself: kept in the catalog, not used as matches.
PEDAGOGY = re.compile(r'pedagog|teaching|teacher|for educators|in education(al practices?)?\b|higher education|classroom', re.I)
sw = [c for c in catalog['courses'] if not c['is_nptel'] and not PEDAGOGY.search(c['title'])]

clean = lambda s: re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9 ]', ' ', (s or '').lower()))
def title_key(t):
    t = re.sub(r'^\s*(?:[A-Z]{2,6}[- ]?\d{2,4}[A-Z]?|[A-Z]{2,4})\s*[:\-–]\s*', '', t)  # "MCS-211 : ...", "HP: ..."
    t = re.sub(r'\((?:as per nep 2020|old title[^)]*)\)', ' ', t, flags=re.I)
    return clean(t)
def syl(c):
    s = c.get('syllabus') or {}
    return s.get('raw', '') if isinstance(s, dict) and s.get('raw') != 'NA' else ''

q = [clean((c['course_name'] + ' ') * 3 + syl(c)[:600]) for c in cf]
qn = [clean(c['course_name']) for c in cf]
t = [title_key(c['title']) for c in sw]
S = 0
for kw, qq in ((dict(analyzer='word', ngram_range=(1, 2), stop_words='english', sublinear_tf=True), q),
               (dict(analyzer='char_wb', ngram_range=(3, 5), sublinear_tf=True), qn)):
    v = TfidfVectorizer(**kw).fit(t + qq)
    S = S + cosine_similarity(v.transform(qq), v.transform(t))
S /= 2

SKIP = re.compile(r'\bthesis|candidacy|^(btech |minor |msc )?project|independent project|interdisciplinary ug project|^national|^NCN|practices for comprehensive', re.I)
# manual corrections where text similarity picks the wrong course: code -> list of swayam_ids ([] = no suitable match)
OVERRIDE = {
 'LAL320': ['cec26_hs121'],                    # Intro to Psychology -> General Psychology (scorer preferred Educational/Health Psychology)
 'LAL100': ['ini26_ed23', 'nou26_ge110'],      # Communication Skills; drops "Communication Skills (Arabic)"
 'MTL603': ['nou26_me10'],                     # Digital Manufacturing covers CAD/CAM; "Lean Manufacturing" is a different topic
 'MAL405': [],                                 # ordinary differential equations; only a PDE course is on offer
 'ECP301': [],                                 # SDR/USRP communication lab, not communication skills
 'PHL010': [], 'PHP011': [], 'PHP102': [],     # intro physics / physics labs: "Radiation Physics" is unrelated
 'CYL401': [],                                 # Coordination Chemistry matched "Event Coordination and Control"
 'BML615': [],                                 # Biomaterials matched "Environmental Science and Engineering"
 'EEL524': [],                                 # Computer Aided Power System Analysis matched "CAD/CAM"
 'LAL248': [],                                 # Health Behaviour Change matched "Organizational Behaviour"
 'EEP307': [],                                 # electrical instrumentation lab matched "Chemical Instrumentation"
 'ECL101': [],                                 # Basic Electronics matched "Application in Power Electronics Engineering"
 'DSP505': [],                                 # programming lab matched "AI and Engineering Economics for Managers"
 'PHL403': [],                                 # Mathematical Physics matched "Mathematical Modeling"
 # same-subject courses that scored just under the 0.35 cut-off
 'LAL227': ['cec26_lg27'],                     # Women's Literature -> Women's Writing
 'LAL621': ['ini26_cm23'],                     # Applied Econometrics -> Econometric Methods
 'LAL252': ['ini26_hs56'],                     # Introduction to Stress and Coping -> Stress Management
 'LAN102': ['ini26_hs46'],                     # Speaking and Writing Skills -> Writing Skills
 'EEL521': ['nou26_ge80'],                     # Renewable and Distributed Energy Systems -> Renewable Energy Technology
}
# individual wrong candidates to drop from an otherwise automatic match list
BLOCK = {
 'CYL010': ['nou26_ge98'], 'CYL020': ['nou26_ge98'], 'CYP011': ['nou26_ge98'],   # "Food Fundamentals and Chemistry"
 'MAL010': ['cec26_ma14'], 'MAL020': ['cec26_ma14'], 'MAL100': ['cec26_ma14'], 'MAL101': ['cec26_ma14'],  # calculus courses vs Discrete Mathematics
 'DSL502': ['imb26_mg297'],                                                    # "AI and Engineering Economics for Managers"
}
# sequential first-year names with no syllabus in courses.json: the match rests on the name alone, so never call it "strong"
GENERIC = re.compile(r'^(mathematics|physics|chemistry|english)( lab)?[\s\-]*(i{1,2}|1|2)?$', re.I)

by_id = {c['swayam_id']: c for c in sw}
KEEP = ('swayam_id', 'national_coordinator', 'host_institute', 'instructors', 'credits', 'weeks', 'level',
        'instruction_language', 'start_date', 'end_date', 'url')
def match(c, score):
    return {'title': c['title'], 'score': score, **{k: c[k] for k in KEEP}}

out, stats = [], {'strong': 0, 'partial': 0, 'manual': 0, 'none': 0, 'skipped': 0}
for i, c in enumerate(cf):
    code, name = c['course_code'], c['course_name']
    rec = {'course_code': code, 'course_name': name, 'is_lab': bool(re.match(r'^[A-Z]{2}P', code.replace(' ', ''))),
           'confidence': 'none', 'swayam_matches': []}
    if SKIP.search(name) or SKIP.search(code):
        rec['confidence'] = 'not_applicable'; stats['skipped'] += 1
    elif code in OVERRIDE:
        rec['swayam_matches'] = [match(by_id[s], None) for s in OVERRIDE[code] if s in by_id]
        rec['confidence'] = 'manual' if rec['swayam_matches'] else 'none'; stats[rec['confidence']] += 1
    else:
        top, ms, seen = float(S[i].max()), [], set()
        for j in np.argsort(-S[i])[:15]:
            sc = float(S[i, j])
            if sc < 0.35 or sc < top - 0.15 or sw[j]['swayam_id'] in BLOCK.get(code, []): continue
            key = t[j]
            if key in seen and len(ms) >= 3: continue
            seen.add(key); ms.append(match(sw[j], round(sc, 3)))
            if len(seen) == 3 and len(ms) >= 3: break
        rec['swayam_matches'] = ms
        rec['confidence'] = 'none' if not ms else 'strong' if ms[0]['score'] >= 0.5 else 'partial'
        if ms and GENERIC.match(name.strip()) and not syl(c):
            rec['confidence'] = 'partial'; rec['note'] = 'generic course name and no syllabus: matched on name only, verify'
        stats[rec['confidence']] += 1
    out.append(rec)

json.dump({'generated_by': 'scripts/mapSwayam.py', 'semester': catalog['semester'], 'catalog': 'src/data/swayam_catalog.json',
           'scope': 'SWAYAM courses from non-NPTEL coordinators (CEC, IIMB, NITTTR, INI, UGC, IGNOU); NPTEL courses: see nptel_mapping.json',
           'confidence_legend': {'strong': 'title/syllabus very similar', 'partial': 'related, verify before use',
                                 'manual': 'hand-picked closest SWAYAM courses', 'none': 'no similar SWAYAM course found',
                                 'not_applicable': 'thesis/project/candidacy etc.'},
           'stats': stats, 'courses': out}, open(OUT, 'w', encoding='utf8'), indent=1, ensure_ascii=False)
missing = [s for v in OVERRIDE.values() for s in v if s not in by_id] + [s for v in BLOCK.values() for s in v if not any(c['swayam_id'] == s for c in catalog['courses'])]
print(stats, len(out), 'courses;', len(sw), 'SWAYAM (non-NPTEL, non-pedagogy) candidates', '; unknown ids in OVERRIDE/BLOCK:', missing or 'none')
