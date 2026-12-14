# Kế hoạch quy hoạch ô phố Hoàn Kiếm trong Avoria Life

**Trạng thái dự thảo để duyệt.** Mục tiêu là từ vỉa hè có thể nhận ra miệng ngõ, đi qua ngõ đến đúng nhóm nhà hoặc sân chung. Khi nhìn từ trên xuống và tắt mái, người xem vẫn đọc được cùng một cấu trúc.

**Phạm vi** gồm toàn bộ khu bên trong đường bao của `/lab/hanoi`. Hai ô Tràng Thi và phía bắc là hai phép thử thiết kế trước khi áp dụng cho các ô còn lại. Các quyết định về footprint, hướng cửa và hành lang đi bộ thuộc mặt bằng. Chiều cao, mái và vật liệu được xét sau khi mặt bằng đạt yêu cầu.

## Bàn giao cho Antigravity — bắt đầu tại đây

> **Tiến độ thực tế (cập nhật 2026-11-27):**
> - **A0–A2:** Hoàn thành. PO đã phê duyệt **Tràng Thi = `T1`** (bỏ duy nhất `#1302`, nắn thẳng `-20005`, thêm nhánh nội sân `-20006`, dịch 4 căn chữ L `-22300..-22303` quanh sân `201,3 m²`), **Khu phía Bắc = `B2`** (giữ 2 miệng Hàng Gai & Hàng Đào, giữ nguyên `0 m` tim đường `-23015`/`-27026`, mở sân khuỷu `114,8 m²` phục vụ 5 căn) và **giữ nguyên 100% `#214`, `#212` cùng mọi khối `big` chưa xác minh**.
> - **A3:** Hoàn thành trong code (11 file gồm cả bổ sung dọn/dịch prop miệng ngõ lên vỉa hè); generator deterministic (`SHA256` trùng 2 lần), `vitest` 132/132, `unittest` 5/5, `typecheck` 12/12, `game-client build` & `web build` pass.
> - **A4:** Hoàn thành kiểm chứng hình học, bảo toàn dữ liệu, mặt bằng tắt mái, ảnh 3D `1050×700`, ảnh tầm mắt và video đi thử WASD liên tục cả 2 ô mẫu. [Tràng Thi T1](../../handoff/city/2026-11-26-hanoi-block-layout/a4-wasd-trang-thi.webm) · [Khu phía Bắc B2](../../handoff/city/2026-11-26-hanoi-block-layout/a4-wasd-khu-phia-bac.webm) · [Log tọa độ](../../handoff/city/2026-11-26-hanoi-block-layout/a4-wasd-video-log.json)
> - **A5:** Trong 41 ô phố, 7 ô đã sửa và kiểm chứng, 8 ô giữ tốt đã chụp ảnh, 6 ô là mặt nước hoặc công viên và 1 ô là khối công trình bảo vệ. **Còn 19 ô cần rà hoặc xác minh**, gồm cả các ô đã mở một phần lối. Các việc còn lại gồm bổ sung ảnh và lượt đi thử WASD cho các cụm đang rà, rồi kiểm tra chiều cao, mái và vật liệu sau khi chốt mặt bằng. [Bảng 41 ô](../../handoff/city/2026-11-26-hanoi-block-layout/blocks.csv) · [Mặt bằng tổng hợp](../../handoff/city/2026-11-26-hanoi-block-layout/full-map-diff.svg)
> - **Hồ sơ lưu trong repo:** [`docs/handoff/city/2026-11-26-hanoi-block-layout/README.md`](../../handoff/city/2026-11-26-hanoi-block-layout/README.md)
> - **Mục 1 (phần tuyến cảnh quan):** Đã đối chiếu [16 tuyến `path` theo ID](../../handoff/city/2026-11-26-hanoi-block-layout/landscape-paths.md). Cả 48 đoạn đạt kiểm tra đi dọc tim. Giữ hiện trạng các tuyến.
> - **A5, mở rộng HK-025:** Đã nối Ngõ 17 Lê Lai tới đường đi bộ phía bắc qua ngách 2 m và thêm nhánh vào sân sau #493. Đã giải phóng mặt tiền Cung Giải Trí trong lab bằng chỉnh hai lô fill. [Mặt bằng mạng ngõ](../../handoff/city/2026-11-26-hanoi-block-layout/hk-025-le-lai-network.svg) · [Ảnh mặt tiền](../../handoff/city/2026-11-26-hanoi-block-layout/images/cung-giai-tri-mat-tien.jpg)
> - **A5, cụm Cầu Gỗ–Đinh Liệt:** Đã rà HK-004 đến HK-007, mở 7 ngách cho 10 nhà. Hoàn tất hình học HK-004, HK-006, HK-007. HK-005 đã mở lối cho 6 nhà và còn 3 nhà chờ xác minh. [Mặt bằng cụm](../../handoff/city/2026-11-26-hanoi-block-layout/cum-cau-go-dinh-liet.svg)
> - **A5, đối chiếu nguồn bản đồ:** Đã chồng lớp đường OSM và nhà Overture lên 41 ô, khoanh các đoạn tim chưa khớp và bổ sung Ngõ 39 Phố Tràng Tiền #−23023 qua HK-037/HK-038 trong lab. Vẫn cần rà chi tiết nhà phía sau và các tuyến chưa xác nhận. [Bản đồ đối chiếu](../../handoff/city/2026-11-26-hanoi-block-layout/osm-overture-doi-chieu.html) · [Bảng 41 ô](../../handoff/city/2026-11-26-hanoi-block-layout/osm-overture-41-o.csv)
> - **A5, rà ngõ toàn vùng:** So với các bản trước khi nắn và lọc ngõ, phục hồi lối #743 và bổ sung 6 đoạn ở Ngõ Huyện, Nguyễn Hữu Huân, Hàng Dầu, Gia Ngư. [Kết quả rà ngõ toàn bản đồ](../../handoff/city/2026-11-26-hanoi-block-layout/ngo-toan-ban-do.md)
> - **A5, Báo Khánh HK-022:** Xác minh #231 là khối nội bộ của Báo Nhân Dân, khách tiếp cận từ 71 Hàng Trống. Theo ngoại lệ đã duyệt, thêm lối khách phía tây của Đình Nam Hương #232 vào lab từ 75 Hàng Trống, giữ hướng đình và footprint va chạm. Đã đi thử qua cổng đến chiếu nghỉ. [Hồ sơ Báo Khánh](../../handoff/city/2026-11-26-hanoi-block-layout/ngo-toan-ban-do.md#hk-022--b%C3%A1o-kh%C3%A1nh)
> - **Mục 5, đi thử ngõ mới:** Đã đi hết 7 đoạn #−23024 đến #−23030 bằng phím W. Lượt đi phát hiện bậc Tượng đài Cảm Tử Quân lấn vào nút Hàng Dầu; đã nắn hai nhánh và kiểm tra lại. [Ảnh đối chiếu](../../handoff/city/2026-11-26-hanoi-block-layout/images/ngo-wasd-7-tuyen.jpg) · [Log tọa độ](../../handoff/city/2026-11-26-hanoi-block-layout/ngo-wasd-log.json)
> - **A5, cụm Nhà Chung HK-026/HK-027:** Đã rà 25 nhà, bổ sung lối tới 7 nhà và nối 5,78 m đầu ngõ OSM vào lối hiện có tới cửa #2810. Giữ nguyên mặt bằng toàn bộ nhà. Còn 18 nhà cần xác minh, trong đó có các đoạn chạm #190/#193 hoặc vướng mái tham chiếu. [Kết quả cả cụm](../../handoff/city/2026-11-26-hanoi-block-layout/ngo-toan-ban-do.md#hk-026--hk-027--nh%C3%A0-chung)
> - **A5, Quang Trung – Hai Bà Trưng HK-032/HK-035:** Rà 35 nhà. Đã mở lối cho 9 nhà và nối phần đầu tuyến OSM #599635074 vào lối #395. Còn 26 nhà chưa xác minh được lối đủ rộng. [Kết quả cả cụm](../../handoff/city/2026-11-26-hanoi-block-layout/ngo-toan-ban-do.md#hk-032--hk-035--quang-trung--hai-b%C3%A0-tr%C6%B0ng)
> - **A5, Tràng Tiền – Ngô Quyền HK-037/HK-038:** Rà 21 nhà, bổ sung 12 ngách tới 15 cửa. Đã đi thử Ngõ 39 Phố Tràng Tiền dài 77,8 m và cả 12 nhánh. Giữ toàn bộ mặt bằng nhà. Còn 6 nhà cần xác minh lối. [Ảnh đi thử](../../handoff/city/2026-11-26-hanoi-block-layout/images/trang-tien-ngo-quyen-di-thu.jpg) · [Log tọa độ](../../handoff/city/2026-11-26-hanoi-block-layout/trang-tien-wasd-log.json)
> - **A5, Bà Triệu – Hai Bà Trưng – Quang Trung HK-036/HK-039:** Rà 10 nhà, mở 7 ngách. Thu 3 lô fill trong ranh cũ và giữ lối cửa. HK-039 đã nối cả hai nhà cần xử lý. HK-036 còn 3 nhà chờ xác minh. [Ảnh đi thử](../../handoff/city/2026-11-26-hanoi-block-layout/images/ba-trieu-quang-trung-di-thu.jpg) · [Log tọa độ](../../handoff/city/2026-11-26-hanoi-block-layout/ba-trieu-wasd-log.json)
> - **R5, ngân sách dựng cảnh trong lab:** Đo lại bản hiện tại khi cảnh đã tải đủ. Toàn cảnh giảm từ 2.172.236 xuống 1.100.110 tam giác, tầm mắt Tràng Thi từ 667.535 xuống 535.879 tam giác/khung. Cả hai đạt ngưỡng. [Số đo 5 góc máy](../../handoff/city/2026-11-26-hanoi-block-layout/r5-perf-stats.json) · [Ảnh trước/sau](../../handoff/city/2026-11-26-hanoi-block-layout/images/r5-truoc-sau.jpg)
> - **Tầm nhìn trong `/lab/hanoi`:** Khi đi bộ, sương bắt đầu ở 145 m và che kín cảnh ở 430 m. Camera cắt ở 470 m, còn lưới chi tiết mặt tiền, kính và biển hiệu được ẩn theo khoảng cách 200 m tới mép ô. Camera toàn cảnh cắt ở 1.700 m. R5 dùng các mốc này và chia lưới bó vỉa theo ô để bỏ phần ngoài khung hình ở tầm phố.

**Lượt thực hiện đầu tiên chạy từ A0 đến A2.** Bàn giao hai phương án mặt bằng có tọa độ và ID để chủ dự án duyệt. A3–A5 là phần triển khai sau khi chủ dự án chọn mặt bằng. Nếu chủ dự án đã duyệt một bản cụ thể, ghi lại tên bản đó rồi chạy tiếp từ A3. Trạng thái đầu vào hiện tại là bản đề xuất.

### A0. Mở đúng workspace và lưu baseline của lần làm mới

Chạy trong PowerShell tại máy có checkout đang dùng. Có nhiều file đang sửa và file untracked chứa cả generator lẫn bố cục hiện tại. Đọc trực tiếp working tree. Bản clone chỉ có HEAD sẽ thiếu công việc trước đó. Nếu thiếu file trong danh sách bên dưới, xác định đúng checkout trước khi tạo lại bất kỳ dữ liệu nào.

```powershell
Set-Location -LiteralPath 'D:\Project\game\avorialife'
git status --short --branch
Get-Content -Encoding utf8 AGENTS.md,apps/web/AGENTS.md,docs/engineering/STRUCTURE.md
Get-Content -Encoding utf8 docs/superpowers/specs/2026-11-26-hanoi-ngo-quy-hoach-design.md
python -c "import shapely; print(shapely.__version__)"
```

Generator cần Shapely 2. Đọc thêm các skill repo `avoria-game-client` và `threejs-visual-validation`. Nếu connector Notion hoạt động, đọc Art Bible, spec Hoàn Kiếm và AC liên quan, ghi đường dẫn cùng trạng thái quyết định. Thiếu tài liệu chỉ chặn quyết định đụng đến ranh chưa rõ.

| Đọc file | Dùng vào việc gì |
|---|---|
| `scripts/hanoi-frontage.py`, `scripts/hanoi_alleys.py`, `scripts/hanoi-fill-reserved.cjs` | Truy nguồn lô mặt phố, đường nhập và các vùng tránh. |
| `apps/web/public/maps/hanoi-preview.json` | Snapshot đầu vào của lab. |
| `scripts/hanoi-lab-access.py` | `generate(data)` chọn lối và lô. Tìm `TRANG_THI_COURT`, `TRANG_THI_HOUSE_LOTS`, `terrace_lots`, `find_access`, `LAB_REPLACED` để hiểu những gì đã tồn tại. |
| `scripts/hanoi_court_network.py` | Tìm hành lang, đặt lô theo cạnh ngõ, kiểm tra footprint và khoảng hở. |
| `apps/web/src/app/lab/hanoi/hanoi-planning.ts` | `planHanoiPreview` ghép cảnh đang hiển thị. `createPreviewWalk` tạo collision thực tế của lab. |
| `apps/web/src/app/lab/hanoi/hanoi-access.generated.json` | Output của generator. Chỉ đọc hoặc sinh lại bằng lệnh ở A3. |
| `tmp/hanoi-layout-review/` nếu có | Bằng chứng đợt trước. Hai file `before.json` và `after.json` ở đây thuộc lần sửa trước. |

Tạo thư mục QA mới, lưu hash đầu vào và xuất **map đã ghép** bằng đoạn dưới. Dùng cùng đoạn xuất cho cả trước và sau. Khi thực hiện A0 hãy giữ biến `$qaDir` trong phiên PowerShell hoặc ghi lại đường dẫn tuyệt đối vừa tạo.

```powershell
$qaDir = Join-Path (Get-Location) ("tmp/hanoi-block-design-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $qaDir -ErrorAction Stop | Out-Null
git status --short --branch | Set-Content -Encoding utf8 (Join-Path $qaDir 'git-before.txt')
Get-FileHash apps/web/public/maps/hanoi-preview.json,apps/web/src/app/lab/hanoi/hanoi-access.generated.json |
  Format-List | Out-File (Join-Path $qaDir 'input-hashes.txt')
$exportLab = @'
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (mod, file) => mod._compile(ts.transpileModule(
  fs.readFileSync(file, "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }
).outputText, file);
const lab = require("./apps/web/src/app/lab/hanoi/hanoi-planning.ts");
const input = require("./apps/web/public/maps/hanoi-preview.json");
const map = lab.planHanoiPreview(input);
const walk = lab.createPreviewWalk(map);
const foot = require("./packages/game-config/dist").isPedestrianPath;
const blocked = map.roads.filter(r => foot(r.kind)).flatMap(r =>
  r.line.slice(1).flatMap((p,i) => walk.clear(r.line[i], p) ? [] : [{id:r.id, segment:i}]));
const output = {map, blocked, fronts:lab.hanoiAccess.fronts, rearFronts:lab.hanoiAccess.rearFronts,
  courts:lab.hanoiAccess.courts};
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(output));
console.log(JSON.stringify({bounds:map.bounds, roads:map.roads.length, blocked}));
'@
$exportLab | node - (Join-Path $qaDir 'baseline.json')
```

Đoạn xuất đã được kiểm tra trên working tree lúc viết handoff: 815 road records và `blocked: []`. Đây là số đối chứng theo snapshot, không phải số tuyến bắt buộc của thiết kế mới. Nếu package dist thiếu, build `pnpm --filter @avoria/game-config build` rồi chạy lại. Mở lab bằng `pnpm --dir apps/web dev` và truy cập `http://localhost:3000/lab/hanoi`.

### A1. Lập hồ sơ hai ô, xác định đối tượng thật trên ảnh

Các khung dưới đây chỉ dùng để tìm vị trí. Theo các phố bao quanh để xác định polygon của ô thật trước khi chọn lô được phép sửa.

| Khóa hồ sơ | Khung tìm kiếm X, Z | Mốc phải kiểm tra trong baseline |
|---|---|---|
| `trang-thi` | X −220…−110, Z 177…287 | Ngõ 7 ID 766, nhánh −20004, ngõ xuyên sân −20005, nhà 1302 và bốn lô −22300…−22303. Tuyến −20005 đã tồn tại. Ghi rõ hai đầu tuyến và các cửa hiện dựa vào nó. |
| `north` | X −53…57, Z −513…−403 | Có các footprint lớn giao khung như 155, 212, 280 và 214. In ID lên mặt bằng, đối chiếu với camera để nhận đúng mái vàng. Ba ngách −27015, −27016, −27026 thuộc baseline mới. |

Để lấy ID thật, chạy tiếp trong cùng phiên. Quy ước `point.y` của snapshot là trục Z trên mặt đất, còn chiều cao 3D nằm trên trục Y.

```powershell
@'
import json, sys
from pathlib import Path
from shapely.geometry import Polygon, LineString, box
out = Path(sys.argv[1])
city = json.loads((out / "baseline.json").read_text(encoding="utf8"))["map"]
def xy(ring):
    return [(p["x"], p["y"]) for p in ring]
for name, bounds in {"trang-thi":(-220,177,-110,287),"north":(-53,-513,57,-403)}.items():
    zone = box(*bounds)
    houses = [h for h in city["buildings"] if not h.get("hidden3d") and
              Polygon(xy(h["outline"]), [xy(r) for r in h.get("holes", [])]).buffer(0).intersects(zone)]
    roads = [r for r in city["roads"] if len(r["line"]) >= 2 and LineString(xy(r["line"])).intersects(zone)]
    (out / (name+"-inventory.json")).write_text(json.dumps({"bounds":bounds,"houses":houses,"roads":roads},
        ensure_ascii=False, indent=2), encoding="utf8")
    print(name, len(houses), "houses,", len(roads), "roads")
'@ | python -X utf8 - $qaDir
```

### A2. Tạo gói duyệt mặt bằng, chưa chỉnh runtime

1. Từ inventory, vẽ `trang-thi-plan.svg` và `north-plan.svg`. Mỗi file có hai khung cùng tọa độ, cùng tỷ lệ: hiện trạng và phương án. Ghi hướng Bắc, tên phố biên, miệng ngõ, mép sân, các nhà liên quan và mũi tên chỉ cửa. Tạo thêm lớp chỉ hiện tim đường cũ/mới. Màu riêng cho nhà giữ, nhà dịch, lô bỏ và vùng bảo vệ.
2. **Tràng Thi:** lần theo 766 đến −20005. Vẽ một polygon sân lệch bên nằm trong đất được phép sắp lại. Thử dãy chữ L bằng các lô fill thật. Ghi footprint cũ/mới và cửa của mỗi căn tham gia; ghi căn nào mất nếu dành đất làm sân. Kiểm tra vẫn đi tiếp được đến đầu kia của ngõ xuyên sân. Khi phương án giữ tim đường nhưng dịch dãy nhà, ghi đúng thay đổi đó.
3. **Khu bắc:** khoanh đúng một ô bao bởi phố, nhận dạng công trình lớn trên ảnh, đánh dấu cạnh có thể mở miệng ngõ. Vẽ hai lựa chọn trên cùng nền: ngõ cụt tới sân cuối và ngõ thông sang một lối có thật. Bỏ lựa chọn nào đâm vào vùng bảo vệ hoặc cần cắt footprint chưa xác minh. Ghi ID các căn thực sự được phục vụ bởi lựa chọn còn lại.
4. Lưu hình học đề xuất vào `proposal.geojson` trong thư mục QA. Dùng GeoJSON như định dạng trao đổi nội bộ, tọa độ local mét [X,Z]; ghi rõ hệ tọa độ này trong README của gói. Mỗi feature có `block`, `action`, `sourceIds`, `servedHouseIds`, `reason`; geometry là polygon nhà/sân, polyline ngõ hoặc point cửa. Đối tượng dịch có cả feature cũ và feature mới cùng khóa đối chiếu. Đây là artifact để duyệt, không thêm schema sản phẩm.
5. Lưu `decision.md` gồm phương án đề xuất, đánh đổi, ranh cần xác nhận và liên kết tới hai bản vẽ. Chủ dự án cần quyết định **lô nào được dịch/bỏ ở Tràng Thi** và **chọn đầu cụt hay lối thông ở khu bắc**. Nếu chưa đủ đất hợp lệ, chỉ ra ID vật cản và đoạn bị chặn ngay trên bản vẽ.
6. Tự kiểm trước khi trình: nhìn bản vẽ không mái vẫn truy được một đường từ vỉa hè đến từng cửa trong phạm vi sửa; từng sân có danh sách nhà dùng chung; mọi đường tô “mới” đã so bằng hiệu hình học với baseline. Đổi ID, tách polyline hoặc đảo thứ tự điểm không tạo thành đường mới.

### A3. Chuyển phương án được chọn vào pipeline

- Viết regression cho kết quả mong muốn từ **geometry được duyệt** trước. Đặt trong `apps/web/test/hanoi-roads.spec.ts` nếu kiểm tra route/door. Chạy `pnpm exec vitest run apps/web/test/hanoi-roads.spec.ts`; xác nhận assertion mới phát hiện đúng thiếu sót của baseline. Đọc các assertion tọa độ cũ; chỉ đổi những assertion mâu thuẫn trực tiếp với phương án đã duyệt và ghi lý do.
- Đưa outline sân, tim ngõ, cửa và ID lô được phép di chuyển vào nguồn quy hoạch. Với Tràng Thi, thay định nghĩa lô/tuyến cũ tương ứng trong generator, giữ nguyên liên kết với phố và các cửa ngoài phạm vi. Với khu bắc, dùng ô thật làm giới hạn xử lý. Chỉ đưa quy tắc vào generator dùng chung nếu chứng minh cùng lỗi ở ô khác.
- Trình tự sinh: giữ vùng bảo vệ → trừ hành lang và sân khỏi đất đặt nhà → đặt hoặc dịch lô → chọn cạnh cửa → kiểm tra tuyến từ cửa qua sân/ngõ tới phố → sinh lớp lát và xanh. Khi một phương án không đủ đất, trả về ID lô cùng lý do loại; không tự dời landmark để thuật toán thành công.
- Dùng `planHanoiPreview` cho render và `createPreviewWalk` cho test. Với tuyến gấp khúc, kiểm mọi đoạn liên tiếp và cả nút rẽ. Nếu cần mở rộng format `approach` sang nhiều đoạn, cập nhật tất cả nơi đang chỉ lấy hai điểm đầu.
- Chạy generator hai lần; hash phải trùng. Xuất map mới trong cùng thư mục QA.

```powershell
python scripts/hanoi-lab-access.py
if ($LASTEXITCODE -ne 0) { throw "Generator failed" }
$file = 'apps/web/src/app/lab/hanoi/hanoi-access.generated.json'
$firstHash = (Get-FileHash $file).Hash
python scripts/hanoi-lab-access.py
if ($LASTEXITCODE -ne 0 -or (Get-FileHash $file).Hash -ne $firstHash) { throw "Generator output differs" }
$exportLab | node - (Join-Path $qaDir 'candidate.json')
```

### A4. Kiểm tra hai ô mẫu trước khi mở rộng

| Phép kiểm | Cách chạy và bằng chứng cần lưu | Khi thất bại |
|---|---|---|
| Đường có đổi thật | Cắt tim đường cũ/mới theo polygon ô thật. Dùng Shapely union và difference hai chiều, ghi dung sai theo độ chính xác tọa độ nguồn. Xuất số mét thêm/bỏ và bản đồ overlay. So polygon sân/nhà ở lớp riêng. | Tô lại bản đồ hoặc sửa phương án nếu hiện trạng và đề xuất trùng nhau ngoài ý đồ đã duyệt. |
| Cửa nối được tới phố | Từ trung điểm cạnh cửa đi theo approach, qua sân nếu có, vào ngõ rồi tới phố. Kiểm tra đường liên tục trong graph và `walk.clear` trên từng đoạn; kiểm tra cả polygon hành lang với vật cản. | Ghi house ID, road ID và tọa độ đoạn đầu tiên lỗi. Sửa cửa, tuyến hoặc vị trí nhà ở nguồn. |
| Bảo toàn dữ liệu | So theo ID và geometry các landmark, GLB, hồ, xanh nguồn, lô dịch vụ, NPC và phố hiện hữu. So cả hai bên đường biên ô. | Đưa diff ngoài phạm vi về nguyên trạng trước khi chạy ô kế tiếp. |
| Chất lượng thị giác | Dùng cùng viewport 1050×700 cho mỗi cặp. Camera nghiêng Tràng Thi ở [−117,67,281], nhìn [−165,0,232]; khu bắc ở [50,75,−400], nhìn [2,0,−458]. Thêm một góc thẳng đứng và một góc tầm mắt tại miệng ngõ. Ghi camera thực tế vào manifest. | Chụp lại nếu đổi camera. Quay lại A2 nếu cùng camera chỉ thấy đổi mái và cao độ mà bố cục đã duyệt chưa đọc được. |
| Đi thực địa trong lab | Quay một lượt WASD liên tục ngoài vỉa hè → miệng ngõ → sân/cửa cuối ở mỗi ô; với ngõ thông đi ra đầu còn lại. Ghi điểm đầu/cuối, ảnh nút rẽ, lỗi che khuất và va chạm. | Ghi đúng tuyến chưa đi hết; sửa rồi đi lại trước khi đánh dấu đạt. |

### A5. Phủ toàn bản đồ và kết thúc

Dùng 20 vùng 1A–5D làm chỉ mục tìm kiếm; lấy **ô phố thật** làm đơn vị thiết kế. Tạo `blocks.csv` với các cột `blockId, zone, boundaryStreets, boundsXZ, typology, issue, cause, protectedIds, changedIds, servedHouseIds, status, evidence, blocker`. Một ô qua hai vùng có một blockId. Mỗi đợt triển khai theo cụm ô giáp nhau, dùng lại A1–A4. Với ô đã đẹp, lưu ảnh và lý do giữ. Với khối chưa rõ công năng, lưu footprint cùng phần bị ảnh hưởng và tiếp tục các ô độc lập.

Handoff cuối gồm bảng tổng số ô theo trạng thái, danh sách còn vướng, bản đồ diff toàn khu, ảnh nhiều dạng ô, đường dẫn video đi thử, log kiểm tra ở mục 5 và danh sách file thực sự sửa. Báo riêng kết quả của lab và mọi ảnh hưởng đến renderer dùng chung với `/play`. Thiếu bằng chứng ở ô nào thì ghi rõ ô đó.

## 1. Chốt hiện trạng và quyền thay đổi

- [x] Kiểm tra Git và chụp lại trạng thái lab đang chạy, kể cả dữ liệu chưa commit. Dùng hiện trạng **sau lần sửa vừa rồi** làm mốc mới. Lưu bằng chứng đợt này ở thư mục riêng để còn đối chiếu được cả hai lần sửa.
- [x] Đọc spec trong `docs/superpowers/specs/2026-11-26-hanoi-ngo-quy-hoach-design.md`, Acceptance Criteria của chủ dự án và tài liệu Notion/ADR khi có quyền. Ghi rõ nguồn xác nhận cho từng ngoại lệ. Khi ranh sử dụng của khối OSM còn mơ hồ, khoanh vùng giữ nguyên và tiếp tục thiết kế phần đất xác định được.
- [x] Lập lớp bảo vệ gồm phố chính, đường một chiều, mặt nước, vườn đã có, landmark, GLB, lô dịch vụ, lối vào, hàng rào và vị trí NPC. Ghi ID cùng hình học trước sửa để kiểm tra tự động sau mỗi đợt.
- [x] Dùng 20 khu từ 1A đến 5D làm chỉ mục khảo sát. Bên trong từng khu, lần theo các phố bao quanh để xác định **ô phố thật**. Một ô nằm qua hai khu chỉ có một hồ sơ thiết kế. Ghi tên phố biên, tọa độ, camera, ID nhà và đường liên quan. *(Đã lập đủ 41 ô trong `blocks.csv` và đối chiếu 16 tuyến `landscape-paths.md` ở `e63e75c`.)*

**Đầu ra** là bản đồ nền cùng bảng mỗi ô thuộc một trong bốn nhóm: được phép sắp lại lô sinh tự động, giữ nguyên, cần xác minh ranh hoặc đã đủ chất lượng. Đối chiếu 217 footprint phía sau và 16 đường cảnh quan còn mở trong báo cáo trước theo danh sách ID. Số lượng đó là mốc rà soát, không phải chỉ tiêu mở thêm ngõ.

## 2. Vẽ hai mặt bằng để duyệt

| Ô mẫu | Bố cục đề xuất | Điều cần thấy ở bản vẽ |
|---|---|---|
| Sân Tràng Thi, quanh X −165, Z 232 | Giữ miệng Ngõ 7. Từ phố đi qua đoạn hẹp rồi mở vào sân lệch bên. Xếp các lô dân cư có thể di chuyển thành hai cạnh chữ L, cửa quay vào sân. Kiểm tra lối đi tiếp đang được ngõ xuyên sân phục vụ. | Từ phố nhìn thấy hướng vào sân. Đứng trong sân nhận ra các cửa dùng chung sân. Phần giữa dành cho đi lại. Ghi cụ thể lô nào dịch, gộp vào sân hoặc giữ vị trí. |
| Ô phía bắc, quanh X 2, Z −458 | Giữ nút giao và dãy nhà mặt phố. Tìm một miệng ngõ từ cạnh phố phù hợp rồi vạch tuyến dọc theo chiều sâu lô. Nhà trong ngõ bám cạnh lối đi. | Thấy được chuỗi từ phố tới cửa cuối. Thử điểm kết ở sân trước và phương án thông sang đường bên nếu có hành lang thật. Khối mái vàng lớn có ID, ranh bảo vệ và nguồn xác minh trước khi xem xét chia lô. |

- [x] Vẽ hai cột **hiện trạng / đề xuất** cùng tỷ lệ, hướng bắc và khung nhìn. Hiện phố, ranh nhà, cạnh cửa, miệng ngõ, tim và bề rộng lối đi, sân, cây và vật cản; ẩn toàn bộ mái.
- [x] Trong mỗi ô, đánh dấu ba điểm đứng: ngoài vỉa hè, ngay sau miệng ngõ và trước cửa cuối hoặc trong sân. Vẽ mũi tên hướng nhìn và đường đi qua ba điểm. Mỗi sân ghi ID của các nhà dùng sân.
- [x] Xuất lớp chênh lệch riêng cho **đường thêm, nắn, bỏ, giữ**, và lớp riêng cho nhà **dịch, xoay, chia, bỏ**. Một đoạn ngõ giữ đúng vị trí vẫn có thể tốt lên nhờ sắp lại nhà, nhưng bảng phải ghi rõ tim đoạn đó giữ nguyên.
- [x] Đặt hai phương án cạnh nhau tại điểm có đánh đổi. Với Tràng Thi, so diện tích sân hữu dụng với số lô phải dịch. Với khu bắc, so nhà được phục vụ và tác động lên mặt phố giữa ngõ cụt và ngõ thông. Dùng kích thước đo trên snapshot và quy cách ngõ/ngách hiện có.

**Điểm duyệt đầu tiên** là hai mặt bằng và danh sách thay đổi theo ID. Người xem phải chỉ được miệng ngõ, đường tới cửa và nhóm nhà quanh sân khi toàn bộ nhà có cùng chiều cao. Nếu còn phải dựa vào màu mái để giải thích, sửa mặt bằng ở bước này. *(Đã duyệt: Tràng Thi `T1`, Khu phía Bắc `B2`, giữ nguyên `#214`/`#212` và mọi khối `big`.)*

## 3. Dựng hai ô mẫu từ mặt bằng đã chọn

- [x] Trong `scripts/hanoi-lab-access.py`, dành đất cho miệng ngõ, hành lang đi bộ và sân trước khi xếp lô dân cư. Đối chiếu các tuyến và lô Tràng Thi đang khai báo để tránh giữ đồng thời tuyến cũ và tuyến thay thế.
- [x] Trong `scripts/hanoi_court_network.py`, dùng kiểm tra hình học hiện có cho cả bề rộng tuyến. Với mỗi lô, chọn cạnh cửa nhìn ra phố, ngõ hoặc sân. Nếu cửa quay vào sân, kiểm tra đủ hai đoạn từ cửa tới sân và từ sân ra mạng phố. Loại phương án có cửa quay vào tường hoặc miệng ngõ bị chắn.
- [x] Sinh lại snapshot bằng `python scripts/hanoi-lab-access.py`. Trong `apps/web/src/app/lab/hanoi/hanoi-planning.ts`, dùng cùng bản quy hoạch cho `planHanoiPreview` và `createPreviewWalk`. Đối chiếu mặt lát trong `HanoiPreview.tsx` với polygon sân đã vẽ.
- [x] Chạy hai ô với nhà cùng chiều cao, rồi bật lại renderer thường. Chỉ điều chỉnh mặt tiền, mái hoặc nhịp tầng khi các căn đúng vị trí nhưng vẫn khó phân biệt. Với renderer dùng chung, kiểm tra ảnh hưởng đến các cảnh Hà Nội khác. *(Đã kiểm chứng thêm và lọc/dịch prop miệng ngõ lên vỉa hè trong `street-life.ts`, `sidewalk-life.tsx`, `district-signs.ts`, `HanoiSigns.tsx`.)*

**Điểm duyệt thứ hai** là hai ô chạy được trong lab. Mỗi ô có ảnh cùng camera trên cao, góc nghiêng và tầm người đi bộ, kèm một lượt đi liên tục từ phố đến cửa cuối. Ghi rõ đoạn nào thực sự đổi hình học. *(Đã đạt cho 2 ô mẫu; lưu tại `docs/handoff/city/2026-11-26-hanoi-block-layout/`.)*

## 4. Áp dụng theo hình dạng từng ô trên toàn bản đồ

| Hình dạng hoặc ràng buộc | Cách chọn bố cục | Lý do giữ hoặc sửa |
|---|---|---|
| Ô nông, cửa đều tới được phố | Dãy nhà mặt phố, khoảng thoáng phía sau | Giữ tuyến phố; chỉ sửa lô quay sai hoặc sân bị chia vụn. |
| Ô sâu, hẹp | Một ngõ dọc phục vụ các mặt tiền phía trong | Chỉ thêm nhánh khi nhóm cửa cụ thể cần lối riêng. |
| Ô có lõi rộng và nhiều cửa phía sau | Ngõ mở ra sân chung, nhà bao hai hoặc ba cạnh tùy đất | Người dùng sân và lối ra phố phải thể hiện được trên bản vẽ. |
| Ô méo, có nhiều mặt phố | Chọn cửa ngõ theo hướng lô và điểm đi bộ thực tế | Chỉ nối xuyên khi cả hai đầu có ích và có đủ hành lang. |
| Ô có landmark, hồ, vườn hoặc footprint chưa rõ | Lấy ranh bảo vệ làm mép quy hoạch | Giữ khoảng nhìn và đường tiếp cận đã có; ghi phần cần quyết định riêng. |

- [x] Ưu tiên các ô có nhà phía sau mất lối vào, tiếp đến ô có đường đi được nhưng khó nhận ra miệng, rồi các ô có sân và cây xanh rời rạc. Xử lý theo cụm ô liền kề để kiểm tra cả hai bên một phố. *(Đã hoàn tất đợt phủ toàn bản đồ ở `e63e75c`: 2 ô mẫu, `HK-025`, `HK-004`..`HK-007`, Nhà Chung, Quang Trung–Hai Bà Trưng, Tràng Tiền–Ngô Quyền, Bà Triệu, Hàng Dầu; `19` ô `held_needs_boundary_verification` chỉ giữ nguyên các phần vướng `big`/khe `< 2 m`.)*
- [x] Mỗi ô lập một hàng gồm phố biên, vấn đề, nguyên nhân, loại bố cục, ID thay đổi, nhà được phục vụ, ảnh kiểm tra và phần còn vướng. Ô giữ nguyên cũng cần có lý do và ảnh. *(Đã đủ 41 hàng trong `blocks.csv`; có ảnh hai ô mẫu, `HK-025`, 8 ô `kept_good` và các cụm mới mở ở `e63e75c`.)*
- [ ] Sau từng cụm, so hình học ngoài phạm vi vừa sửa, kiểm tra phố tiếp giáp và toàn bộ lớp bảo vệ. Nếu một quy tắc sinh lô làm hỏng ô khác, sửa quy tắc hoặc giới hạn điều kiện áp dụng trước khi mở rộng. *(Đã kiểm qua cho toàn đợt `e63e75c`; mở lại mục này nếu PO duyệt cắt tiếp phần `held_*`.)*

## 5. Kiểm chứng và bàn giao

- [x] **Hình học và kết nối.** Kiểm tra trùng footprint, hành lang cả bề rộng, miệng ngõ giao với phố/vỉa hè và các cửa của từng nhà trong phạm vi sửa. Dùng `createPreviewWalk` với vật cản thực tế gồm cây, tường và lô có rào. Mỗi ngõ cụt phải ghi được cửa hoặc sân phục vụ. *(Đạt cho 2 ô mẫu + toàn bộ 816 tuyến `blocked: []`.)*
- [x] **Trực quan.** Chụp lại cùng camera, viewport và ánh sáng. Bàn giao bản mặt bằng tắt mái, lớp đường chênh lệch, ảnh 3D và lượt đi bằng WASD qua các miệng ngõ đã đổi. Ghi riêng những tuyến chỉ được kiểm tra tự động. *(Đã hoàn tất cho 2 ô mẫu và toàn bộ các cụm mở thêm ở `e63e75c` — log WASD & ảnh trong `docs/handoff/city/2026-11-26-hanoi-block-layout/`.)*
- [x] **Hồi quy.** Chạy generator hai lần từ cùng đầu vào và so nội dung. Chạy `pnpm exec vitest run hanoi`, `python -m unittest discover -s scripts -p test_import_osm_city.py`, `pnpm typecheck`, `pnpm lint`, `pnpm --filter @avoria/game-client build` và `pnpm --filter @avoria/web build`. Báo exit code và phạm vi thực của lint.
- [x] **Chi phí dựng cảnh.** Đo số tam giác, draw calls và thời gian dựng hình ở cùng năm góc A4. Chrome WebGPU đạt cả hai mốc R5, 1.100.110 tam giác toàn cảnh và 535.879 tam giác/khung ở miệng Ngõ 7 Tràng Thi.
- [x] **Bàn giao.** Tổng hợp số ô thật đã rà, đã sửa, giữ nguyên, chờ xác minh và chưa kiểm tra. Đính kèm danh sách ID, ảnh và kết quả test. Giữ nguyên dữ liệu lưu trữ và cơ chế gameplay. Không commit, push hoặc deploy. *(Đã bàn giao toàn bộ 41 ô ở `docs/handoff/city/2026-11-26-hanoi-block-layout/`: `7` sửa/xác minh, `8` giữ tốt, `6` mặt nước/công viên, `1` khối lớn, `19` giữ ranh `big`/khe `< 2 m` chờ PO nếu cần mở thêm.)*

**Thứ tự thực hiện đề xuất:** chốt baseline → duyệt hai mặt bằng → đi thử hai ô mẫu → triển khai theo cụm đến hết 20 khu khảo sát → nghiệm thu từng ô. Việc đầu tiên để chủ dự án xem là mặt bằng Tràng Thi có đánh dấu chính xác phần đất chuyển thành sân, các căn đổi vị trí và tuyến từ vỉa hè đến từng cửa.
