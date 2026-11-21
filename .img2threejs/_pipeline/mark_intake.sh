# Ghi nhận các bước đầu vào (đã làm tay: phân tích, đánh giá ảnh, spec, vật liệu) trước khi dựng lượt: bash mark_intake.sh <dir>
D=$1; export PYTHONUTF8=1; F=~/.claude/skills/img2threejs/forge; cd "$(dirname "$0")/../$D"; st=.img2threejs/state.json
python $F/stage2_spec/validate_sculpt_spec.py object-sculpt-spec.json --strict-quality --json > strict.json 2>&1
printf "read gates_reference.md + self_correction.md; photo-vs-procedural caveat applies\n" > review-contract.md
m() { python $F/state.py mark "$@" --state $st >/dev/null 2>&1 || echo "mark fail $1"; }
m image-analysis --evidence analysis.md; m reference-suitability --evidence suitability.md; m reference-admission --evidence admission.json
m local-spec-search --evidence assessment.json; m pre-spec-assessment --evidence assessment.json; m detail-inventory --evidence object-sculpt-spec.json
python $F/state.py mark projection-route --state $st --status skipped --reason "stylized procedural building; no painted/patterned surface needing projected reference pixels" >/dev/null
m spec-authoring --evidence object-sculpt-spec.json; m material-evidence --evidence material-analysis.json; m material-spec-wiring --evidence object-sculpt-spec.json; m strict-validation --evidence strict.json
python $F/next.py --state $st object-sculpt-spec.json | sed -n 1,2p
