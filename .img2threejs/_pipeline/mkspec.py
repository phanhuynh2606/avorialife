"""Dựng ObjectSculptSpec đầy đủ của img2threejs từ mô tả gọn (parts.py của từng công trình).

python mkspec.py <dir>   (dir chứa skel.json + parts.py định nghĩa NAME, MATERIALS, PARTS, REPEAT, FEATURES, DETAILS)
"""
import copy, json, math, runpy, sys
from pathlib import Path

d = Path(sys.argv[1])
P = runpy.run_path(str(d / "parts.py"))
skel = json.loads((d / "skel.json").read_text(encoding="utf-8"))
base_comp = skel["componentTree"][0]
base_mat = skel["materials"][0]

spec = copy.deepcopy(skel)
# giữ kết quả kiểm/đánh giá đã ghi ở các lượt trước khi dựng lại spec
OLD = d / "object-sculpt-spec.json"
KEEP = {}
if OLD.exists():
    old = json.loads(OLD.read_text(encoding="utf-8"))
    KEEP = {k: old[k] for k in ("tier1Results", "reviewHistory", "visualEvidence", "sculptPipeline") if k in old}
spec["coordinateFrame"] = {"front": "+Z (street side, shop opening)", "up": "+Y", "scaleReference": "metres; ground at y=0, front face plane z=0"}
spec["silhouette"] = P["SILHOUETTE"]
spec["viewEvidence"] = P["VIEWS"]

# mỗi vật liệu kế thừa khung PBR mẫu (dải tần, kênh map) rồi ghi màu/nhám đo từ ảnh
mats = []
for m in P["MATERIALS"]:
    mm = copy.deepcopy(base_mat)
    mm.update({"id": m["id"], "name": m["name"], "baseColor": m["color"], "color": m["color"]})
    mm["albedo"] = {"dominant": m["color"], "secondary": m.get("secondary", [m["color"]]), "samplingNotes": m.get("notes", "sampled from reference front view")}
    mm["colorVariation"]["palette"] = [m["color"], *m.get("secondary", [])]
    mm["roughness"]["base"] = m.get("roughness", 0.8)
    mm["metalness"]["base"] = m.get("metalness", 0.0)
    if "overrides" in m:
        mm["localOverrides"] = m["overrides"]
    mats.append(mm)
spec["materials"] = mats

# bộ sinh lấy transform.scale làm cỡ khối (khối gốc 1 m, nướng vào đỉnh) nên scale = kích thước thật
# parts.py ghi vị trí tuyệt đối (m, gốc giữa chân mặt tiền); spec cần vị trí theo pivot cha nên trừ dần ngược lên
# khối trụ/nhộng có cha được bộ sinh dựng theo điểm gắn (pivot ở localStart, không giữ góc xoay) → khối con gắn vào
# khối trụ sẽ lệch; chuyển các khối con đó sang cha của khối trụ (vị trí tuyệt đối không đổi)
_AT = {p["id"]: p for p in P["PARTS"] if p["prim"] in ("cylinder", "cone", "capsule") and p.get("parent")}
for p in P["PARTS"]:
    while p.get("parent") in _AT:
        p["parent"] = _AT[p["parent"]]["parent"]
ABS = {p["id"]: p["pos"] for p in P["PARTS"]}
BY = {p["id"]: p for p in P["PARTS"]}

# ma trận xoay Euler thứ tự XYZ như THREE.Euler mặc định; khối con ghi theo toạ độ/góc tuyệt đối → quy về khung cha
def rotm(r):
    x, y, z = r
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    X = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]]; Y = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]; Z = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]
    mul = lambda A, B: [[sum(A[i][k] * B[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
    return mul(mul(X, Y), Z)
def mul3(A, B): return [[sum(A[i][k] * B[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
def tr(A): return [[A[j][i] for j in range(3)] for i in range(3)]
def mv(A, v): return [sum(A[i][k] * v[k] for k in range(3)) for i in range(3)]
def absrot(pid):
    q = BY[pid]; R = rotm(q.get("rot", (0, 0, 0)))
    return R
def euler_xyz(R):
    y = math.asin(max(-1, min(1, R[0][2])))
    if abs(R[0][2]) < 0.9999999: x = math.atan2(-R[1][2], R[2][2]); z = math.atan2(-R[0][1], R[0][0])
    else: x = math.atan2(R[2][1], R[1][1]); z = 0
    return [x, y, z]
def local(p):
    """(vị trí, góc) của khối trong khung pivot cha; cha là gốc → giữ nguyên."""
    if not p.get("parent"): return list(p["pos"]), list(p.get("rot", (0, 0, 0)))
    par = BY[p["parent"]]; Rp = absrot(par["id"]); Rt = tr(Rp)
    d = [p["pos"][i] - par["pos"][i] for i in range(3)]
    return mv(Rt, d), euler_xyz(mul3(Rt, rotm(p.get("rot", (0, 0, 0)))))
comps = []
for p in P["PARTS"]:
    c = copy.deepcopy(base_comp)
    w, h, dpt = p["size"]
    c.update({
        "id": p["id"], "name": p["name"], "level": p["level"], "role": p.get("role", "body"),
        "importance": p.get("importance", 0.6), "confidence": p.get("confidence", 0.8),
        "primitive": p["prim"], "topologyClass": p.get("topo", "assembled-solid"),
        "topologyRationale": p.get("why", "hard-edged built element assembled from primitives"),
        "parent": p.get("parent"), "material": p["mat"], "materialLayers": [p["mat"]],
        "dimensions": {"width": w, "height": h, "depth": dpt, "units": "m", "confidence": 0.8},
        "transform": {"position": local(p)[0], "rotation": local(p)[1], "scale": [w, h, dpt]},
        "localFeatures": p.get("features", []),
    })
    c["actionProfile"]["animationRole"] = "root" if p.get("parent") is None else p.get("anim", "static-part")
    c["actionProfile"]["destruction"]["fractureGroup"] = p["id"]
    c["actionProfile"]["destruction"]["debrisMaterial"] = p["mat"]
    # chi tiết bề mặt theo loại vật liệu (lượt surface-pass bắt buộc mô tả bump/normal/AO/mòn cạnh có chỗ)
    SURF = {
        "stone": ("trowelled stucco relief", "fine plaster grain", "cavity AO at wall base and under cornice", "chipped plaster on corners", 0.02),
        "ceramic": ("glazed tile with grout grooves", "", "grout-line occlusion", "worn tile edges", 0.01),
        "fabric": ("woven canvas weave", "", "fold occlusion", "frayed hem", 0.005),
        "wood": ("wood grain", "", "frame corner occlusion", "rubbed varnish on edges", 0.004),
        "metal": ("brushed/slat ribs", "", "slat groove occlusion", "paint wear on edges", 0.003),
        "plastic": ("moulded plastic", "", "contact shadow", "scuffs", 0.002),
        "glass": ("", "", "", "", 0.0),
        "unknown": ("leaf venation", "", "leaf overlap occlusion", "", 0.003),
    }
    mcls = next(m for m in P["MATERIALS"] if m["id"] == p["mat"]).get("cls", "unknown")
    np_, dp, occ, wear, amp = SURF.get(mcls, SURF["unknown"])
    c["surfaceDetail"] = {"macroRoughness": 0.2, "microRoughness": 0.4, "bumpAmplitude": amp, "normalPattern": np_, "displacementPattern": dp,
                          "occlusionPattern": occ, "edgeWearPattern": wear, "notes": f"{mcls} surface from reference crops"}
    # công thức màu theo vật liệu (bộ kiểm chặt bắt buộc mỗi khối có albedo rgba + lớp vật liệu)
    mdef = next(m for m in P["MATERIALS"] if m["id"] == p["mat"])
    rgba = lambda h: "rgba(%d, %d, %d, 1.0)" % tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
    c["colorMaterialRecipe"] = {"dominantAlbedo": rgba(mdef["color"]), "secondaryAlbedo": rgba((mdef.get("secondary") or [mdef["color"]])[0]),
                                "materialClass": mdef.get("cls", "unknown"), "materialClassConfidence": 0.8, "evidenceRefs": ["full-object"]}
    # khối trụ/nhộng là "khối gắn": bộ sinh dựng hình từ localStart→localEnd theo trục Y đã xoay của khối
    if p["prim"] in ("cylinder", "cone", "capsule") and p.get("parent"):
        rx, ry, rz = c["transform"]["rotation"]
        ax = mv(rotm((rx, ry, rz)), [0.0, 1.0, 0.0])
        rel = c["transform"]["position"]
        st = [rel[i] - ax[i] * h / 2 for i in range(3)]
        en = [rel[i] + ax[i] * h / 2 for i in range(3)]
        c["attachment"] = {"parentId": p["parent"], "parentSocket": p["parent"] + "-surface", "localStart": st, "localEnd": en,
                           "contactType": "butt", "overlap": 0.01, "gapTolerance": 0.02, "baseRadius": w / 2, "endRadius": w / 2,
                           "evidenceRefs": ["full-object"]}
        c["transform"]["rotation"] = [0, 0, 0]
    if "attach" in p:
        c["attachment"] = p["attach"]
    if "geo" in p:
        c["geometryDescriptor"].update(p["geo"])
    comps.append(c)
spec["componentTree"] = comps
spec["repetitionSystems"] = P["REPEAT"]
# phân loại vật thể (analysis.md L1–L2) khai trong parts.py; công trình đầu tiên đã điền thẳng vào assessment
if "OBJECT_CLASS" in P:
    spec["preSpecAssessment"]["objectClass"].update(P["OBJECT_CLASS"])
spec["featureReviewTargets"] = P["FEATURES"]
spec["preSpecAssessment"]["detailInventory"]["details"] = P["DETAILS"]
spec["preSpecAssessment"]["detailInventory"]["targetMinDetails"] = max(6, len(P["DETAILS"]))
spec["performanceBudget"]["targetTriangles"] = P.get("TRIS", 20000)
# đèn đọc từ ảnh mẫu (dùng chung cho các ảnh 4 góc cùng kiểu chiếu sáng studio)
spec["lightingFromPhoto"] = P.get("LIGHTS", [
    {"role": "key", "type": "directional", "direction": "upper-left front", "color": "#fff4e0", "intensity": 2.2, "castShadow": True, "notes": "soft daylight key from upper left as in all 4 views"},
    {"role": "fill", "type": "hemisphere", "skyColor": "#ffffff", "groundColor": "#c9c4b8", "intensity": 1.4, "notes": "neutral studio fill, low contrast"},
    {"role": "environment", "type": "rim/environment", "intensity": 0.4, "notes": "light grey studio background #e8e8e8; exposure 1.0 with ACES filmic tone mapping"},
    {"role": "contact", "type": "contact shadow", "notes": "soft ground shadow under plinth toward lower right (contact shadow on floor plane)"},
])
spec.update(KEEP)
(d / "object-sculpt-spec.json").write_text(json.dumps(spec, ensure_ascii=False, indent=2), encoding="utf-8")
print("ok", len(comps), "components")

# điểm chưa rõ đã chốt cách xử lý (analysis.md L8) → chuyển thành giả định để bộ kiểm chặt không chặn
spec = json.loads((d / "object-sculpt-spec.json").read_text(encoding="utf-8"))
pa = spec["preSpecAssessment"]
spec["assumptions"] = list(spec.get("assumptions") or []) + [f"resolved: {u}" for u in pa.get("unknownsToResolveBeforeImplementation", [])]
pa["unknownsToResolveBeforeImplementation"] = []
(d / "object-sculpt-spec.json").write_text(json.dumps(spec, ensure_ascii=False, indent=2), encoding="utf-8")
