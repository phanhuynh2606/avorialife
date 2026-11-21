"""Đổi đường dẫn map vật liệu (Windows tương đối; trong chuỗi TS mỗi dấu gạch ngược là 2 ký tự) thành URL /lab-i2t/<n>/...

python fixurls.py <file.ts> <n>
"""
import re
import sys

path, name = sys.argv[1:3]
t = open(path, encoding="utf-8").read()
BS2 = chr(92) * 2  # 2 ký tự gạch ngược như trong mã nguồn TS
pattern = re.compile("material-evidence(?:" + re.escape(BS2) + r"[A-Za-z0-9_.\-]+)+")
t = pattern.sub(lambda m: f"/lab-i2t/{name}/" + m.group(0).replace(BS2, "/"), t)
open(path, "w", encoding="utf-8").write(t)
print("fixed", t.count(f"/lab-i2t/{name}/material-evidence/"))
