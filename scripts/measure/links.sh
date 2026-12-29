#!/usr/bin/env bash
# Which sites link to a job system, from the newest web graph.
set -euo pipefail
B=https://data.commoncrawl.org
P=projects/hyperlinkgraph/cc-main-2026-oct-nov-dec/host/cc-main-2026-oct-nov-dec-host
export B
mkdir -p v e out
df -h . | tail -1
got() { curl -sfL --retry 8 --retry-all-errors --retry-delay 5 -A job-board-research/1.0 "$B/$1" -o "$2"; }
export -f got
got "$P-vertices.paths.gz" v.paths.gz
got "$P-edges.paths.gz" e.paths.gz
date -u
zcat v.paths.gz | xargs -P 6 -I{} bash -c 'got "{}" "v/$(basename {})"'
du -sh v; date -u
cat > systems.txt <<'S'
io\.greenhouse(\.eu)?\.(boards|job-boards|boards-api|api|app)
co\.lever(\.eu)?\.(jobs|api)
com\.ashbyhq\.(jobs|api)
com\.workable\.(apply|jobs)
com\.recruitee\.[^.]+
com\.teamtailor\.[^.]+
(com|de)\.personio\.jobs\.[^.]+
com\.bamboohr\.[^.]+
com\.applytojob\.[^.]+
com\.gem\.jobs
com\.rippling\.(ats|ats-us1|rippling-ats)
com\.rippling-ats\.[^.]+
com\.smartrecruiters\.(careers|jobs)
com\.myworkdayjobs(\..+)?
com\.myworkdaysite(\..+)?
com\.icims\.[^.]+
hr\.breezy\.[^.]+
com\.pinpointhq\.[^.]+
co\.comeet
com\.comeet
com\.jobvite\.jobs
com\.ultipro\.[^.]+
com\.ukg\.[^.]+
com\.paylocity\.recruiting
com\.adp\.(workforcenow|recruiting|myjobs|jobs)
com\.paycomonline(\..+)?
com\.successfactors(\..+)?
eu\.successfactors(\..+)?
com\.oraclecloud\..+
net\.taleo\..+
net\.avature\.[^.]+
com\.hibob\.careers\.[^.]+
io\.softgarden\.[^.]+
com\.join
com\.factorialhr\.[^.]+
io\.traffit\.[^.]+
com\.dover\.app
com\.eightfold(\..+)?
ai\.eightfold(\..+)?
com\.phenompeople(\..+)?
com\.freshteam\.[^.]+
com\.zohorecruit(\..+)?
com\.keka\.[^.]+
com\.recruiterbox\.[^.]+
com\.careers-page\.[^.]+
com\.careers-page
com\.isolvedhire\.[^.]+
com\.applicantpro\.[^.]+
com\.applicantstack\.[^.]+
com\.csod\.[^.]+
com\.paycor\.recruitingbypaycor
com\.governmentjobs(\..+)?
com\.schoolspring\..+
org\.applitrack(\..+)?
com\.applitrack\..+
com\.wellfound
com\.workatastartup
com\.homerun\.[^.]+
co\.homerun\.[^.]+
com\.jobylon(\..+)?
com\.varbi\..+
no\.webcruiter\..+
com\.reachmee\..+
com\.welcomekit(\..+)?
com\.welcometothejungle
com\.talentclue\..+
com\.trakstar\.[^.]+
com\.hire\.trakstar\.[^.]+
com\.jobscore\.careers
com\.polymer\.jobs
io\.polymer\.jobs
com\.notion\.site
site\.notion\..+
S
paste -sd'|' systems.txt | sed 's/^/\\t(/; s/$/)(\\.www)?$/' > re.txt
ls v/*.gz | xargs -P 4 -I{} bash -c 'zcat {} | grep -P -f re.txt > {}.t || true'
cat v/*.t > out/to.tsv; rm v/*.t
wc -l out/to.tsv; date -u
cut -f1 out/to.tsv > ids.txt
cat > part.sh <<'S'
set -euo pipefail
f="e/$(basename "$1")"
got "$1" "$f"
zcat "$f" | mawk 'NR==FNR{t[$1];next} ($2 in t){print $1"\t"$2}' ids.txt - > "$f.t"
rm "$f"
S
zcat e.paths.gz | xargs -P 6 -I{} bash part.sh {}
cat e/*.t > out/edges.tsv
wc -l out/edges.tsv; date -u
cut -f1 out/edges.tsv | sort -u > from.txt; wc -l from.txt
ls v/*.gz | xargs -P 4 -I{} bash -c "zcat {} | mawk 'NR==FNR{f[\$1];next} (\$1 in f){print}' from.txt - > {}.f"
cat v/*.f > out/from.tsv
wc -l out/from.tsv; gzip out/*.tsv; ls -la out; date -u
