# Chạy tuần tự các lượt img2threejs với 1 mức điểm chung khi mô hình đã đủ chi tiết từ lượt đầu: bash allpasses.sh <dir> <ten> <score> "<features-json>" "<note>" [từ-lượt]
D=$1; N=$2; SC=$3; FEAT=$4; NOTE=$5; FROM=${6:-blockout}
cd "$(dirname "$0")/.."
L='{"silhouetteProportion":0.82,"componentStructure":0.8,"formDetail":0.76,"materialSurface":0.72,"lightingCamera":0.72}'
go=0
for P in blockout structural-pass form-refinement material-pass surface-pass lighting-pass interaction-pass optimization-pass; do
  [ $P = $FROM ] && go=1; [ $go = 1 ] || continue
  bash _pipeline/run.sh $D $P $N >/dev/null
  bash _pipeline/review.sh $D $P continue $SC "$L" "$FEAT" "$P: $NOTE" 2>&1 | grep -E "LOCAL_STATE|degenerate True|Error|error:" | grep -v "state error" | tail -2
done
