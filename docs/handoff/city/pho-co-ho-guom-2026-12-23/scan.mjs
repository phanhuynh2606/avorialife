import { HANOI_MAP as map, HANOI_SURFACE, HANOI_OFFSET, HANOI_WALK, hanoiSurfaceAt, planStreetLife } from "../../../../packages/game-config/dist/index.js";
import { buildCityDetailPlan } from "../../../../packages/game-client/src/hanoi/city-detail-plan";
import { CITY_PROP_BOXES } from "../../../../packages/game-client/src/hanoi/city-prop-placements";

// Lưới 2 m để xếp hạng sân cần soi, không thay phép kiểm tra footprint khi xây.
const { treeGroups, sidewalk } = buildCityDetailPlan();
const { poles, lamps, tables, stools } = planStreetLife(HANOI_SURFACE.sidewalk, map);
const step = 2;
const stride = 2000;
const key = (x, y) => x + y * stride;
const cells = new Map();
function disk(x, y, radius, visit) {
  for (let i = Math.ceil((x-radius)/step)*step; i <= x+radius; i += step)
    for (let j = Math.ceil((y-radius)/step)*step; j <= y+radius; j += step)
      if ((i-x)**2 + (j-y)**2 <= radius**2) visit(i, j);
}
for (const { line, name, kind } of map.roads) {
  if (!["primary","secondary","tertiary","minor"].includes(kind)) continue;
  for (let i=1; i<line.length; i++) {
    const a = line[i-1], b = line[i];
    const n = Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/step);
    for (let k=0; k<=n; k++) disk(a.x+(b.x-a.x)*k/n,a.y+(b.y-a.y)*k/n,25,(x,y)=>{
      const id = key(x,y);
      if (!cells.has(id)) cells.set(id, {x,y,name});
    });
  }
}
const clear = (x,y) => cells.delete(key(x,y));
for (const { instances } of treeGroups)
  for (const { position: [x,,z] } of instances) disk(x,z,3,clear);
for (const {x,z} of [...sidewalk,...poles,...lamps,...tables,...stools]) disk(x,z,2,clear);
for (const {x,z,halfL,halfD} of CITY_PROP_BOXES)
  disk(x-HANOI_OFFSET.x,z-HANOI_OFFSET.y,Math.hypot(halfL,halfD),clear);
for (const [id,p] of cells)
  if (hanoiSurfaceAt(p)!=="ground" || !HANOI_WALK.walkable(p)) cells.delete(id);

const lots = [];
for (const [id,p] of cells) {
  cells.delete(id);
  const group = [p];
  for (const {x,y} of group) {
    for (const d of [step,-step,step*stride,-step*stride]) {
      const next = key(x,y)+d;
      if (cells.has(next)) {
        group.push(cells.get(next));
        cells.delete(next);
      }
    }
  }
  // Dải hẹp sát tường có diện tích lớn nhưng không đủ chỗ cho một lô nhà.
  const ids = new Set(group.map(({x,y}) => key(x,y)));
  let radius = 0, center = p;
  for (const q of group) {
    outer: for (let r=1; ; r++) {
      for (let i=-r; i<=r; i++) {
        for (const edge of [-r,r]) {
          if (!ids.has(key(q.x+i*step,q.y+edge*step)) ||
              !ids.has(key(q.x+edge*step,q.y+i*step))) break outer;
        }
      }
      if (r > radius) { radius = r; center = q; }
    }
  }
  const xs = group.map(q=>q.x), ys = group.map(q=>q.y);
  lots.push({area:group.length*step**2, street:center.name, center:[center.x,center.y],
    width:(2*radius+1)*step, bounds:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]});
}
console.log(JSON.stringify(lots.sort((a,b)=>b.area-a.area)));
