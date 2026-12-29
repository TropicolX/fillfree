"""From one file of a crawl's index: each host's pages that look like a job's, and its own list of jobs."""
import sys, re, json, gzip
W = r'(?:careers?|jobs?|karriere|vacanc(?:y|ies)|vacatures?|join-?us|work-?with-?us|work-?for-?us|open-?(?:positions?|roles?)|positions?|emplois?|recrutement|carrieres?|stellen(?:angebote?|anzeigen?)?|lavora-con-noi|trabaja-con-nosotros|empleos?|job-?openings?|openings?|employment|current-openings|current-vacancies|hiring|recruitment|trabalhe-conosco|vagas?|rekrytering|lediga-(?:jobb|tjanster)|ledige-stillinger|kariera|praca|offres?-d-?emploi|job-?offers?|opportunities|roles?|team/jobs|jobb|tyopaikat)'
PRE = r'(?:[a-z]{2}(?:[-_][a-z]{2})?/)?(?:(?:about(?:-us)?|company|corporate|ueber-uns|info|pages|who-we-are|unternehmen|our-company)/)?'
LIST = re.compile(rf'^/{PRE}{W}(?:\.\w+)?/?$', re.I)
JOB = re.compile(rf'^/{PRE}{W}/(?:[a-z0-9_-]{{2,40}}/){{0,2}}([^/?#]{{6,}}?)(?:\.\w+)?/?$', re.I)
THEIRS = re.compile(r'^(?:careers?|jobs?|karriere|vacatures|hiring|join|work|workwithus|recruiting|recruitment|stellen|emploi|empleo|vagas|werkenbij|jobb|rekrytering|kariera|praca)$')
ANY = re.compile(r'^/(?:[^/?#]{2,60}/){0,3}([^/?#]{6,}?)(?:\.\w+)?/?$')
NOT = re.compile(r'^(?:page|tag|category|categories|search|login|log-?in|register|sign-?up|sign-?in|alerts?|location|locations|department|departments|benefits|culture|faq|faqs|contact|privacy.*|terms.*|cookie.*|feed|apply|apply-now|students|internships?|life-at.*|our-(?:people|culture|values|benefits|process)|why-.*|how-we.*|hiring-process|diversity.*|equal.*|index|openings|positions|all-jobs|job-?search|results|vacancies|overview|about.*|testimonials|job-listings?|graduates?|apprenticeships?)$', re.I)
def job(host, path):
    m = JOB.match(path) or (ANY.match(path) if THEIRS.match(host.split('.')[0]) else None)
    if not m: return False
    s = m[1]
    return not NOT.match(s) and (bool(re.search(r'[a-z][-_+%][a-z0-9(]', s, re.I)) or bool(re.search(r'\d{4,}', s)))
def main(out):
    hosts = {}; n = 0
    for line in sys.stdin.buffer:
        n += 1
        try: x = json.loads(line.split(b' ', 2)[2])
        except Exception: continue
        if x.get('status') != '200' or 'html' not in x.get('mime-detected', x.get('mime', '')): continue
        m = re.match(r'https?://([^/:?#]+)(?::\d+)?([^?#]*)(\?[^#]*)?', x['url'])
        if not m or m[3] and len(m[3]) > 60: continue
        host, path = m[1].lower(), m[2] or '/'
        is_list = not m[3] and bool(LIST.match(path)) ; is_job = not is_list and job(host, path)
        if not is_list and not is_job: continue
        h = hosts.setdefault(host, {'jobs': 0, 'its': [], 'list': None})
        at = [x['url'], x['filename'], int(x['offset']), int(x['length'])]
        if is_list:
            if h['list'] is None or len(at[0]) < len(h['list'][0]): h['list'] = at
        else:
            h['jobs'] += 1
            # Three spread over them: the first, and later ones as there come more.
            if len(h['its']) < 3: h['its'].append(at)
            elif h['jobs'] in (8, 32, 128, 512): h['its'][1] = h['its'][2]; h['its'][2] = at
    with gzip.open(out, 'wt') as f: json.dump(hosts, f)
    print(n, 'lines looked at', len(hosts), 'hosts', sum(1 for h in hosts.values() if h['jobs']), 'with pages like a job’s', sum(h['jobs'] for h in hosts.values()), 'pages')
if __name__ == '__main__': main(sys.argv[1])
