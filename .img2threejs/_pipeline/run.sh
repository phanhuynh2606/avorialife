# dựng lại spec + sinh factory + chụp 4 góc cho 1 công trình: bash _pipeline/run.sh <dir> <pass> <tsname>
D=$1; PASS=$2; N=$3; export PYTHONUTF8=1; F=~/.claude/skills/img2threejs/forge; L=/d/Project/game/avorialife/apps/web/src/app/lab/i2t
cd "$(dirname "$0")/.."
python _pipeline/mkspec.py $D >/dev/null && python $F/stage2_spec/apply_material_analysis.py $D/object-sculpt-spec.json $D/material-analysis.json --in-place >/dev/null || exit 1
python $F/stage2_spec/validate_sculpt_spec.py $D/object-sculpt-spec.json --strict-quality | tail -1
python $F/stage3_build/generate_threejs_factory.py $D/object-sculpt-spec.json --out $L/$N.ts --pass-id $PASS --force >/dev/null 2>&1 || { echo GEN-FAIL; exit 1; }
# map vật liệu đo từ ảnh: chép sang public để trang lab nạp được, đổi đường dẫn Windows tương đối thành URL
P=/d/Project/game/avorialife/apps/web/public/lab-i2t/$N; rm -rf $P; mkdir -p $P; cp -r $D/material-evidence $P/
python _pipeline/fixurls.py $L/$N.ts $N
sed -i '1i // @ts-nocheck -- file sinh bởi img2threejs (generate_threejs_factory.py), không theo noUncheckedIndexedAccess của dự án' $L/$N.ts
mkdir -p $D/r
for v in front q34 side back; do timeout 150 "/c/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --enable-unsafe-swiftshader --use-angle=swiftshader --window-size=768,512 --hide-scrollbars --virtual-time-budget=40000 --screenshot="$PWD/$D/r/$PASS-$v.png" "http://localhost:3000/lab/i2t?n=$N&v=$v&mat=plain&bg=ffffff&sh=0&tm=none&f=$([ $v = front ] && echo ${FR:-0.66} || echo 0.82)" >/dev/null 2>&1; done
python -c "
from PIL import Image
out=Image.new('RGB',(1536,1024),'white')
for i,v in enumerate(['front','q34','side','back']):
  out.paste(Image.open('$D/r/$PASS-'+v+'.png').convert('RGB').resize((768,512)),((i%2)*768,(i//2)*512))
out.save('$D/r/$PASS-sheet.png')"
echo done
