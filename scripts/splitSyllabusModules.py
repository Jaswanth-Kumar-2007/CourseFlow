"""Fill syllabus.modules in courses.json by splitting the Course-of-Study text (syllabus.raw) at ';'.
Each module: {index, title, topics}; title = text before the first ':' when it is a short heading, else null."""
import json, re, sys
for path in sys.argv[1:]:
    raw = open(path, encoding='utf8').read()
    courses = json.loads(raw)
    n = 0
    for c in courses:
        syl = c['syllabus']; text = syl.get('raw')
        if not isinstance(text, str) or text.strip() in ('', 'NA'): continue
        text = re.sub(r'\s+', ' ', text.replace('�', '-')).strip()
        mods = []
        for part in re.split(r';\s*', text):
            part = part.strip(' .')
            if len(part) < 3: continue
            m = re.match(r'([^:]{2,70}):\s*(.*)$', part)
            title, topics = (m.group(1).strip(), m.group(2).strip()) if m and m.group(2) else (None, part)
            mods.append({'index': len(mods) + 1, 'title': title, 'topics': topics})
        if mods: syl['modules'] = mods; n += 1
    open(path, 'w', encoding='utf8', newline='').write(json.dumps(courses, indent=2, ensure_ascii=False) + ('\n' if raw.endswith('\n') else ''))
    print(path, n, 'courses with modules')
