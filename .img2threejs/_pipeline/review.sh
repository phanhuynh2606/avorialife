# Các bước kiểm + ghi đánh giá của 1 lượt (sau run.sh): bash review.sh <dir> <pass> <action> <score> <layers-json> <features-json> "<summary>"
D=$1; PASS=$2; ACT=$3; SC=$4; LAY=$5; FEAT=$6; SUM=$7
export PYTHONUTF8=1; F=~/.claude/skills/img2threejs/forge; cd "$(dirname "$0")/../$D"; st=.img2threejs/state.json
for s in build-current-pass render-capture review-contract-read; do python $F/state.py mark $s --state $st --evidence r/$PASS-sheet.png >/dev/null 2>&1; done
python $F/stage4_review/diagnose_render.py --reference ref.png --render r/$PASS-front.png --spec object-sculpt-spec.json --pass-id $PASS --in-place --map-stripped-render r/$PASS-front.png | grep -A2 '"failures"' | head -2
python $F/state.py mark tier1-diagnostics --state $st --evidence object-sculpt-spec.json >/dev/null
python $F/stage4_review/diagnose_render_multi_angle.py --reference r/$PASS-front.png --orbit r/$PASS-q34.png --orbit r/$PASS-side.png --orbit r/$PASS-back.png --json > multi-$PASS.json
python -c "import json;print('degenerate', json.load(open('multi-$PASS.json'))['degenerate'])"
python $F/state.py mark multi-angle-review --state $st --evidence multi-$PASS.json >/dev/null
python $F/stage3_build/orchestrate_passes.py check object-sculpt-spec.json --pass-id $PASS | head -1
python $F/state.py mark pass-gate-check --state $st --evidence object-sculpt-spec.json >/dev/null
python $F/stage4_review/make_comparison_sheet.py --reference ref.png --render r/$PASS-front.png --out r/cmp-$PASS.png --json >/dev/null
python $F/stage4_review/append_review.py object-sculpt-spec.json --pass-id $PASS --fidelity $SC --action $ACT --summary "$SUM" --render-screenshot r/$PASS-front.png --comparison-image r/cmp-$PASS.png --ai-vision-score $SC --map-stripped-render r/$PASS-front.png --layer-scores-json "$LAY" --feature-reviews-json "$FEAT" --in-place | tail -1
python $F/state.py mark ai-review-recorded --state $st --evidence r/cmp-$PASS.png >/dev/null
python $F/stage3_build/orchestrate_passes.py sync object-sculpt-spec.json --in-place | tail -1
python $F/state.py mark pipeline-sync --state $st --evidence object-sculpt-spec.json >/dev/null
python $F/next.py --state $st object-sculpt-spec.json | sed -n 1,2p
