"""Offline Blender pass for the Falco R and Strale 82 lightweight meshes."""
import json
from pathlib import Path
import runpy
import sys

from mathutils import Vector

tools = runpy.run_path(str(Path(__file__).with_name("split-car-driver-doors.py")))
Surface, partition = tools["Surface"], tools["partition"]
path = Path(sys.argv[-1])
data = json.loads(path.read_text())


def local(v):
    # The imported car has a half-turn around Y. Work in Blender, driver at +X.
    x, y, z = v
    return Vector((-x, z, y))


vertices = [(local(p), local(n), (0, 0)) for p, n in zip(data["position"], data["normal"])]
strale = data.get("strale", False)
front, rear, sill, roof, rake, slope = (
    (.64, .56, .28, 1.19, 1.32, .35) if strale else (.70, .535, .28, 1.166, 1.61, 1.18)
)
shell = Surface()
doors = {1: Surface(), -1: Surface()}
hinges = {s: Vector((s * .969, -front, .68)) for s in doors}
trim = 2
for i in range(0, len(data["index"]), 3):
    ids = data["index"][i:i+3]
    corners = [vertices[j] for j in ids]
    kind = data["finish"][ids[0]]
    if strale and kind in (3, 11, 12) and all(
        abs(p.x) < .26 and .27 < p.z < .42 and p.y > 2.14 for p, _, _ in corners
    ):
        continue
    s = 1 if sum(p.x for p, _, _ in corners) > 0 else -1
    # The mirror housing and its glass must travel as one piece.
    if all(s * p.x > .85 and .85 < p.z < 1.01 and
           (-.4 < p.y < -.2 if strale else -.64 < p.y < -.39) for p, _, _ in corners):
        doors[s].add(corners, kind)
        continue
    panel, rest = partition(corners, [
        lambda p: s * p.x - .715 + .36 * max(0, p.z - .84),
        lambda p: p.z - sill, lambda p: roof - p.z,
        lambda p: p.y + front, lambda p: rear - p.y,
        lambda p: p.y + front - rake * (p.z - .83),
        lambda p: rear - p.y - slope * (p.z - .87),
    ])
    for piece in rest:
        # The closed exterior includes a continuous deck under the greenhouse.
        if kind == 0:
            _, pieces = partition(piece, [
                lambda p: .825 - p.x, lambda p: p.x + .825,
                lambda p: p.y + (.62 if strale else .68), lambda p: (.585 if strale else .56) - p.y,
                lambda p: p.z - .69, lambda p: .87 - p.z,
            ])
        else:
            pieces = [piece]
        for remnant in pieces:
            shell.add(remnant, kind)
    if len(panel) < 3:
        continue
    door = doors[s]
    door.add(panel, kind)
    if kind != 0:
        continue
    inset = Vector((-.032*s, 0, 0))
    door.flat([p + inset for p, _, _ in reversed(panel)], trim)
    for a, b in zip(panel, panel[1:] + panel[:1]):
        a, b = a[0], b[0]
        if any(abs(a[k]-v) < 1e-5 and abs(b[k]-v) < 1e-5
               for k, v in [(1, -front), (1, rear), (2, sill)]):
            door.flat([a, b, b + inset, a + inset], trim)

# The Lab draws the interior only while a door is open.
def pack(surface, pivot):
    out = dict(position=[], normal=[], finish=[], index=[], pivot=list(local(pivot)))
    lookup = {}
    for corners, kind in surface.corners:
        face = []
        for point, normal, _ in corners:
            p, n = local(point-pivot), local(normal)
            key = (*p, *n, kind)
            if key not in lookup:
                lookup[key] = len(lookup)
                out["position"].extend(p)
                out["normal"].extend(n)
                out["finish"].append(kind)
            face.append(lookup[key])
        for j in range(1,len(face)-1):
            out["index"].extend((face[0], face[j], face[j+1]))
    return out


result = {"body": pack(shell, Vector((0, 0, 0)))}
for s, name in [(1, "door_driver"), (-1, "door_passenger")]:
    part = pack(doors[s], hinges[s])
    assert {0, 1, trim}.issubset(part["finish"])
    result[name] = part
if strale:
    cabin = Surface()
    _, cushion, _, steering, _, _ = tools["SEATS"]["muscle"]
    # At the clip endpoint hips sit at y=.50 and wrists at z=-.02 in game space.
    leather = 15
    tools["cockpit"](cabin, leather, cushion - .10, steering, 0)
    box = tools["box"]
    box(cabin, (-.78, -.64, .11), (.78, .71, .15), trim)
    box(cabin, (-.73, -.65, .56), (.73, -.44, .78), trim)
    box(cabin, (-.70, .06, .15), (-.12, .60, .314), leather)
    box(cabin, (-.54, .43, .31), (-.12, .53, .91), leather, rake=.15)
    result["driver_cabin"] = pack(cabin, Vector())
path.write_text(json.dumps(result, allow_nan=False))
