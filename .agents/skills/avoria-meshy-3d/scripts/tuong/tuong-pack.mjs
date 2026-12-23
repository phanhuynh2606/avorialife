import {NodeIO} from "@gltf-transform/core"; import {ALL_EXTENSIONS} from "@gltf-transform/extensions";
import {weld,simplify,meshopt,textureCompress,getBounds,flatten,clearNodeTransform,transformMesh} from "@gltf-transform/functions";
import {MeshoptDecoder,MeshoptEncoder,MeshoptSimplifier} from "meshoptimizer"; import sharp from "sharp"; import fs from "node:fs"; import assert from "node:assert/strict";
await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready,MeshoptSimplifier.ready]);
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({"meshopt.decoder":MeshoptDecoder,"meshopt.encoder":MeshoptEncoder});
// [ô w, ô d, cao tối đa, xoay Y (độ), độ nhám, chất lượng webp]
export const T={"nghe-da":[1,1,1.35,0,.92],"rua-doi-hac":[1,1,1.7,0,.6],"trau-da":[2,2,1.9,0,.92],"ech-hoa-sen":[1,1,1,0,.35],"voi-gom":[1,1,.85,0,.35],"ga-trong":[1,1,1.25,0,.7]};
if(fs.existsSync("tuong/xoay.json"))for(const [k,v] of Object.entries(JSON.parse(fs.readFileSync("tuong/xoay.json"))))T[k][3]=v;
for(const [k,[w,d,h,rot,rough]] of Object.entries(T)){
 const doc=await io.read(fs.existsSync(`tuong/to-mau/${k}.glb`)?`tuong/to-mau/${k}.glb`:`tuong/meshy/${k}.glb`); await doc.transform(flatten());
 const sc=doc.getRoot().listScenes()[0]; for(const n of doc.getRoot().listNodes())if(n.getMesh())clearNodeTransform(n);
 const mesh=doc.getRoot().listMeshes()[0], a=rot*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 transformMesh(mesh,[c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]);
 let {min,max}=getBounds(sc); const z=Math.min(w*.94/(max[0]-min[0]),d*.94/(max[2]-min[2]),h/(max[1]-min[1]));
 transformMesh(mesh,[z,0,0,0,0,z,0,0,0,0,z,0,-(min[0]+max[0])/2*z,-min[1]*z,-(min[2]+max[2])/2*z,1]);
 const m=doc.getRoot().listMaterials()[0].setRoughnessFactor(rough).setMetallicFactor(0);
 const n0=mesh.listPrimitives()[0].getIndices().getCount()/3;
 await doc.transform(weld(),simplify({simplifier:MeshoptSimplifier,ratio:5950/n0,error:.004,lockBorder:true}),textureCompress({encoder:sharp,targetFormat:"webp",resize:[512,512],quality:k==="trau-da"?70:80}),meshopt({encoder:MeshoptEncoder,level:"medium"}));
 const f=`tuong/xong/decor_${k.replaceAll("-","_")}.glb`; await io.write(f,doc);
 const r=(await io.read(f)).getRoot(),b=getBounds(r.listScenes()[0]),t=r.listMeshes()[0].listPrimitives()[0].getIndices().getCount()/3,kb=fs.statSync(f).size;
 console.log(k,t,kb,b.min.map(x=>x.toFixed(2)).join(),b.max.map(x=>x.toFixed(2)).join());
 if(!(t<=6000&&kb<=150000&&Math.abs(b.min[1])<.005))console.log("  VƯỢT NGƯỠNG");
}
