import struct,json,io
from PIL import Image
def load(p):
    b=open(p,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); o=20+n; m=struct.unpack('<I',b[o:o+4])[0]; return j,b[o+8:o+8+m]
def images(p):
    j,d=load(p); r=[]
    for im in j.get('images',[]):
        v=j['bufferViews'][im['bufferView']]; r.append((im.get('name'),im.get('mimeType'),d[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]))
    return r
def replace(src,dst,new,edit=None):
    """new: {chỉ số ảnh: bytes}; các bufferView khác chép nguyên byte."""
    j,d=load(src); at={j['images'][i]['bufferView']:b for i,b in new.items()}; out=bytearray()
    for i,v in enumerate(j['bufferViews']):
        ext=v.get('extensions',{}).get('EXT_meshopt_compression') or v.get('extensions',{}).get('KHR_meshopt_compression')
        t=ext or v
        if not ext and v.get('buffer',0)!=0: raise SystemExit('bufferView ngoài buffer 0')
        c=at.get(i) or d[t.get('byteOffset',0):t.get('byteOffset',0)+t['byteLength']]
        while len(out)%8: out.append(0)
        t['byteOffset']=len(out); t['byteLength']=len(c); out+=c
    while len(out)%4: out.append(0)
    j['buffers'][0]['byteLength']=len(out)
    if edit: edit(j)
    s=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode(); s+=b' '*(-len(s)%4)
    open(dst,'wb').write(struct.pack('<4sIIII',b'glTF',2,28+len(s)+len(out),len(s),0x4E4F534A)+s+struct.pack('<II',len(out),0x004E4942)+out)
