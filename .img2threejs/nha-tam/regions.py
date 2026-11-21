import json
R = {
 "bamboo": ("wall_l", (245, 160, 40, 80), "fabric", "woven", "matte"),
 "batten": ("rail_l_0", (245, 253, 40, 10), "wood", "generic", "unfinished"),
 "wood": ("post_0", (218, 200, 18, 150), "wood", "generic", "varnished"),
 "wood_dark": ("door_brace_0", (505, 287, 50, 10), "wood", "generic", "varnished"),
 "brick": ("base", (215, 412, 70, 35), "stone", "natural", "rough-or-polished"),
 "tile": ("roof", (300, 55, 150, 40), "ceramic", "glazed", "glossy"),
 "floor": ("floor_in", (400, 410, 25, 12), "stone", "natural", "rough-or-polished"),
 "jar": ("jar", (400, 290, 60, 60), "ceramic", "glazed", "glossy"),
 "ladle": ("ladle_bowl", (430, 238, 25, 18), "wood", "generic", "varnished"),
 "bucket": ("bucket", (445, 370, 40, 35), "plastic", "generic-polymer", "glossy"),
 "towel": ("towel", (330, 195, 25, 40), "fabric", "woven", "matte"),
 "towel_stripe": ("towel_stripe_0", (330, 273, 25, 8), "fabric", "woven", "matte"),
 "soap": ("soap", (330, 346, 20, 8), "plastic", "generic-polymer", "matte"),
 "dish": ("dish", (325, 354, 30, 8), "ceramic", "glazed", "glossy"),
 "iron": ("door_ring", (548, 292, 18, 30), "metal", "steel", "brushed"),
 "pipe": ("pipe", (175, 240, 30, 14), "wood", "generic", "varnished"),
}
json.dump({"referenceId": "tam-front", "regions": [{"componentId": c, "regionId": m, "sourceImage": "views/front.png", "bbox": {"x": b[0], "y": b[1], "width": b[2], "height": b[3]}, "family": f, "subtype": st, "finish": fi, "materialSpecId": m} for m, (c, b, f, st, fi) in R.items()]}, open("regions.json", "w"), indent=1)
