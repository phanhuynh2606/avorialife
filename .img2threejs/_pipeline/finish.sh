# Các bước kết thúc img2threejs sau 8 lượt: bash finish.sh <dir> <ten-lab>
D=$1; N=$2; export PYTHONUTF8=1; F=~/.claude/skills/img2threejs/forge; cd "$(dirname "$0")/../$D"; st=.img2threejs/state.json
# bản kê cây thành phần lấy từ mô hình đang chạy ở trang lab (?dump=1)
timeout 120 "/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --enable-unsafe-swiftshader --use-angle=swiftshader --virtual-time-budget=30000 --dump-dom "http://localhost:3000/lab/i2t?n=$N&dump=1&mat=plain" 2>/dev/null \
 | python -c "import sys,re,html; t=sys.stdin.read(); m=re.search(r'<pre id=\"dump\">(.*?)</pre>',t,re.S); open('parts.json','w').write(html.unescape(m.group(1)))"
python $F/stage4_review/check_part_coverage.py --spec object-sculpt-spec.json --manifest parts.json --json coverage.json | tail -1
python $F/state.py mark part-coverage --state $st --evidence coverage.json >/dev/null
python $F/state.py mark action-ready --state $st --evidence parts.json >/dev/null
python $F/state.py mark emission-target --state $st --status skipped --reason "artifact of record is the generated TS factory; game uses export_parts.py vertex-coloured merged geometry" >/dev/null
python $F/state.py mark plugin-gates --state $st --status skipped --reason "generic profile, no domain plugin" >/dev/null
python $F/next.py --state $st object-sculpt-spec.json | head -1
