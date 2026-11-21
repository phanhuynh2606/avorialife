# Mở đầu quy trình img2threejs cho 1 công trình: bash init.sh <dir> <sheet.png 4 góc> "<Tên>" <complexity>
D=$1; SHEET=$2; NAME=$3; CX=${4:-complex}
export PYTHONUTF8=1; F=~/.claude/skills/img2threejs/forge; cd "$(dirname "$0")/.."; mkdir -p $D/views $D/r; cd $D
# tách 4 ô (trước, chéo 3/4, cạnh, sau) rồi tách nền trắng cho bộ kiểm bóng dáng
python -c "
from PIL import Image
im=Image.open(r'$SHEET').convert('RGB'); w,h=im.size
for n,b in {'front':(0,0,w//2,h//2),'q34':(w//2,0,w,h//2),'side':(0,h//2,w//2,h),'back':(w//2,h//2,w,h)}.items(): im.crop(b).save(f'views/{n}.png')"
python -I ../_pipeline/matte.py views/front.png ref.png
st=.img2threejs/state.json; rm -rf .img2threejs
python $F/state.py init --state $st --reference ref.png --profile generic --spec object-sculpt-spec.json >/dev/null
python $F/stage1_intake/probe_image.py ref.png >/dev/null
python $F/stage1_intake/check_reference_admission.py ref.png --out admission.json --probe-out probe.json | tail -1
(cd ~/.claude/skills/img2threejs && python forge/stage2_spec/new_pre_spec_assessment.py "$NAME" --image "$OLDPWD/ref.png" --complexity $CX --out "$OLDPWD/assessment.json" >/dev/null)
python $F/stage1_intake/build_detail_inventory.py ref.png --mode grid-3x3 --out-dir detail-inventory --out di.json >/dev/null
(cd ~/.claude/skills/img2threejs && python forge/stage2_spec/new_sculpt_spec.py "$NAME" --image "$OLDPWD/ref.png" --assessment "$OLDPWD/assessment.json" --out "$OLDPWD/skel.json" >/dev/null)
echo init-ok
