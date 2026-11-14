# Prompt tạo ảnh tham chiếu cho img2threejs (mỗi lần 1 vật)

Ghép **[STYLE]** + **[VIEWS]** + phần riêng của vật. Ảnh 1: góc 3/4. Ảnh 2: bảng nhiều góc (thêm [VIEWS]).

**[STYLE]**
```
Stylized low-poly cozy farm game asset, single object only, centered, isolated on plain light grey background, soft studio lighting, no ground scenery, no text. Chunky rounded shapes, clean silhouette, flat colors with gentle gradients. Palette: red-orange #E8573A, warm yellow #F5C04A, leaf green #6B9A2E, wood brown #8A5A3B, sand #F2CFA0, water teal #5FA3A8.
```

**[VIEWS]**
```
Character-sheet layout on the same plain background: isometric 3/4 view on top, below it a straight front view and a straight side view at the same scale, with dimension lines in meters, no other text.
```

## 1. Cây khế
```
A Vietnamese starfruit tree (cây khế): short thick brown trunk with root flare, 4–5 forking branches, rounded clustered canopy of light-green compound leaves, about 20 hanging yellow star-shaped fruits with 5 ridges. Height 6 m, canopy diameter 5 m.
```

## 2. Cây chuối
```
A Vietnamese banana plant clump: 2 pseudo-stems (one tall 4.5 m, one young 2.5 m), each with 6–7 long paddle leaves arching outward, some leaf edges slightly torn, one hanging green-yellow banana bunch with a dark purple flower bud. Small grass at the base.
```

## 3. Chum sành
```
A pair of Vietnamese glazed ceramic water jars (chum): bulbous body, narrow neck, flared rim, one with a round wooden lid, glossy dark red-brown glaze with lighter highlight band. Height 0.9 m.
```

## 4. Bộ bàn trà gỗ
```
A rustic Vietnamese wooden tea set: low rectangular plank table, one bench with backrest, one backless stool, a white porcelain teapot and 3 small cups on the table. Table 1.2 x 0.7 m, height 0.72 m.
```

## 5. Cổng vườn
```
A Vietnamese village farm gate: two thick round wooden log posts on small stone footings, a heavy log crossbeam with protruding ends, a small red clay tile double-pitched roof over the beam, a blank wooden sign board between beams, short picket fence stubs on both sides. Opening 3.2 m wide, 2.6 m clear height, total height 3.2 m.
```

## 6. Đoạn rào gỗ
```
A straight wooden picket fence segment 3 m long: square posts with pointed tops every 0.6 m, two horizontal rails with small iron nails, a taller corner post at each end. Height 1.0 m, corner posts 1.2 m.
```

## 7. Ao sen
```
A small Vietnamese garden pond as a flat ground piece: irregular rounded outline 9 x 8 m, soft muddy bank ring, teal water, a few clusters of grey rounded stones on the bank (not a full ring), lily pads with 3 pink lotus flowers, a reed clump at one edge, a short wooden plank dock with 2 posts reaching over the water.
```

## 8. Chuồng gà
```
A Vietnamese bamboo chicken coop on short stilts: woven bamboo walls, thatched straw roof with overhang, small door with a wooden ramp, a nesting box on the side, a small feed table next to it. Footprint 3 x 2.5 m, height 2.8 m.
```

## 9. Gà
```
A cute stylized hen and rooster pair: hen cream-white with small red comb, rooster with red comb and wattle, orange-brown body and dark green-black curved tail feathers. Hen 0.4 m tall, rooster 0.5 m tall.
```

## 10. Đống rơm
```
Three tied rectangular straw hay bales stacked (2 bottom, 1 on top) with brown twine bands, plus loose straw on the ground around them. Each bale 1.1 x 0.65 x 0.5 m.
```

## 11. Bụi tre
```
A dense Vietnamese bamboo clump: 10 green segmented culms with visible nodes rising from a small earth mound, slightly fanning outward, short side branches with tufts of narrow lance leaves, a few ferns and stones at the base. Height 7 m.
```

## 12. Cây trồng theo giai đoạn (ô ruộng)
```
A growth-stage sheet for one crop on a single 1.6 x 1.6 m raised soil plot with light earth rim: 4 plots side by side showing seedling, young plant, mature plant, ready-to-harvest. Crop: [cải bắp / cà rốt / cà chua / lúa].
```

## 13. Giếng nước
```
A small Vietnamese brick water well: round red-brick ring wall 1.2 m diameter, 0.8 m tall, a wooden frame with a rope pulley and a bucket, mossy stones at the base.
```

## 14. Nhà ống phố cũ (mặt tiền, nhìn từ vườn qua ngõ)
```
A narrow Hanoi old-quarter tube house (nhà ống), 4.5 m wide, 3 storeys (3.2 m each): cream-yellow plaster facade with slight weathering, ground-floor shop with half-open grey roller shutter and a red shop sign board with blank yellow text band, upper floors with wooden French-style shutter doors, small concrete balconies with black wrought-iron railings, potted plants and hanging vines, a red clay tile front roof edge, rooftop stainless steel water tank. Single building only.
```

## 15. Mặt sau nhà ống (quay vào vườn)
```
The rear side of the same Vietnamese tube house: plain plaster wall with uneven paint patches, 3 small square windows with iron grilles, two white air-conditioner outdoor units on brackets, a grey drain pipe running down, rooftop stainless steel water tank and solar water heater. Single building only.
```

## 16. Cột điện + dây
```
A Vietnamese concrete electric pole 8 m tall with a crossarm, ceramic insulators, a grey transformer box, and a messy bundle of black cables hanging and looping around it. Single object only.
```

## 17. Cây hoa sữa
```
A Vietnamese milk-wood tree (hoa sữa, Alstonia scholaris): straight grey trunk 5 m, layered horizontal tiers of dark-green leaf whorls, small clusters of creamy white flowers. Height 9 m.
```

---

# Bộ cây (mẫu bảng thiết kế trang 29a — đính kèm ảnh cà chua Cozy làm mẫu phong cách)

Khung chung, chỉ thay dòng **Object** và **Size**:
```
Create a 3D asset design reference sheet in EXACTLY the art style of the attached image: stylized cozy low-poly, soft rounded toy-like shapes, chunky proportions, hand-painted MATTE texture, no gloss, no photorealism.

Object: <MÔ TẢ CÂY>
Single plant only, no ground tile, no pot, no other objects.
Size: <cao x tán, mét>. All views show the same plant with consistent dimensions.

Layout on plain light grey background, even soft lighting:
- large 3/4 view (top-left)
- orthographic FRONT and SIDE views with dimension lines in meters
- 1 close-up of leaves and fruit/flower
- color palette swatches using only: leaf green #6fa83a, dark leaf #3f7a32, trunk #7a5232, bamboo #c9a55a, fruit yellow #f2d23a, flower red #d8342f, cream #f0dca8
No other text, no spec tables.
```

Mỗi cây ăn quả tạo thêm 1 bản `_bare` (cùng cây, không quả) như trang 29a yêu cầu. Giới hạn tam giác: cây ≤ 3.000, cây ăn quả ≤ 5.000.

| Mã | Object | Size |
|---|---|---|
| tree_starfruit | Vietnamese starfruit tree (cây khế): short thick crooked trunk, wide drooping canopy of small pinnate leaves in clumps, yellow 5-ridged star-shaped carambola fruits hanging from branches | 4 m tall, canopy 5 m |
| tree_banana | banana plant clump: 3 pseudo-stems of different heights, long paddle leaves arching and a few torn, one hanging bunch of green bananas with a purple flower bud | 4 m tall |
| tree_papaya | papaya tree (đu đủ): single slim grey trunk with leaf scars, umbrella crown of large lobed leaves on long stalks, cluster of green-yellow papayas under the crown | 4 m tall |
| tree_mango | mango tree (xoài): sturdy trunk, dense dome canopy of long dark glossy leaves, a few green-yellow mangoes on long stems | 6 m tall, canopy 6 m |
| tree_longan | longan tree (nhãn): low spreading trunk, wide rounded canopy of dark leaves, bunches of small tan round fruits | 5 m tall, canopy 6 m |
| tree_guava | guava tree (ổi): smooth mottled orange-brown bark, open irregular canopy, round light-green guavas | 3.5 m tall |
| tree_pomelo | pomelo tree (bưởi): rounded dense canopy, big pale-green round pomelos | 4 m tall |
| tree_areca | areca palm (cau): tall thin ringed grey trunk, small feather-leaf crown, cluster of orange nuts | 8 m tall |
| tree_coconut | coconut palm: gently curved ringed trunk, feather-leaf crown, cluster of green coconuts | 9 m tall |
| shrub_hibiscus | hibiscus hedge bush (dâm bụt): dense rounded bush with red trumpet flowers | 1.3 m tall, 1.5 m wide |
| shrub_bougainvillea | bougainvillea (hoa giấy): woody climbing bush with masses of magenta papery flowers, to drape over a wall | 2 m tall |
| tree_bamboo | Vietnamese bamboo clump: 8–10 segmented culms with nodes, slightly fanning, short side branches with narrow lance leaf tufts | 7 m tall |
| tree_milkwood | milk-wood tree (hoa sữa): straight trunk, layered horizontal tiers of leaf whorls, creamy white flower clusters | 9 m tall |
| tree_indian_almond | Indian almond tree (bàng): tiered horizontal branches, large paddle leaves, some leaves turning red-orange | 7 m tall |
| tree_flame | royal poinciana (phượng): umbrella canopy of fine feathery leaves covered in red-orange flowers | 7 m tall, canopy 8 m |

---

# Nhà (dùng khung bảng thiết kế trang 29a như bộ cây; giới hạn nhà ≤ 8.000 tam giác)

Nhà ông 3 cấp: tạo cấp 1 trước, cấp 2–3 đính kèm ảnh cấp 1 để giữ dáng, cùng chỗ đứng, cửa luôn quay về sân.

| Mã | Object | Size |
|---|---|---|
| bld_house_t1 | small one-storey Vietnamese countryside house (nhà cấp 4): cream-yellow plaster walls with grey stone plinth, red clay tile gable roof with ridge cap, wooden double door in the middle, two shuttered windows with tiny tile awnings, 3 stone steps | 7 x 4.5 m, 5 m tall |
| bld_house_t2 | the same house upgraded: wider, front veranda with 4 round wooden columns under an extended tile roof, tiled porch floor, wooden bench on the veranda, potted plants | 9 x 6 m, 5.5 m tall |
| bld_house_t3 | the same house as a neat two-storey Vietnamese garden house: ground floor like tier 2, a smaller upper floor with a balcony and green-painted wooden shutters, red tile hip roof, small brick courtyard in front | 10 x 7 m, 8 m tall |
| bld_neighbor_tile | neighbor cottage, background use: plain one-storey house, faded yellow walls, old dark-red tile roof with a few moss patches, simple wooden door and two small windows | 7 x 5 m, 4.5 m tall |
| bld_neighbor_tin | neighbor cottage, background use: one-storey house with corrugated metal roof slightly rusty, pale blue walls, a lean-to kitchen at the side | 7 x 5 m, 4 m tall |
| gate_neighbor | Vietnamese house gate for a neighbor garden: two whitewashed brick pillars with small tiled caps, a pair of dark green iron gate leaves, short hibiscus hedge on both sides | 3 m wide, 2.4 m tall |

---

# Cây cổ thụ (đặt ngoài vườn: gốc trước cổng, đầu ngõ, vườn hàng xóm; ≤ 5.000 tam giác)
Dùng khung bảng thiết kế của bộ cây. Cổ thụ cần đọc được từ xa: thân to, rễ nổi, tán nhiều tầng có khoảng hở.

| Mã | Object | Size |
|---|---|---|
| tree_banyan | ancient Vietnamese banyan tree (cây đa đầu làng): massive gnarled trunk made of many fused twisting roots, thick aerial roots hanging from the branches down to the ground, wide spreading horizontal limbs, huge layered canopy of dense dark-green leaf clumps with visible gaps, a small worn stone altar at the base | 10 m tall, canopy 14 m |
| tree_old_almond | old Indian almond tree (cây bàng cổ thụ): thick grey trunk with knobbly bark, branches growing in clear horizontal tiers like layered umbrellas, large paddle leaves in rosettes at branch tips, about 20% leaves turning red-orange | 9 m tall, canopy 10 m |
| tree_kapok | old red silk-cotton tree (cây gạo): very tall straight trunk with buttress roots and short conical thorns, sparse horizontal branches, few leaves, branches covered with big bright red five-petal flowers | 14 m tall, canopy 9 m |
| tree_dracontomelon | old Hanoi street tree (cây sấu): straight tall trunk with patchy grey-brown bark, dense rounded dark-green canopy, small green round fruits | 12 m tall, canopy 9 m |
| tree_khaya | old mahogany street tree (cây xà cừ): huge trunk with flaking reddish-brown bark patches, high branching, broad irregular dense canopy | 15 m tall, canopy 12 m |

---

## Cây ăn quả: luôn tạo 2 trạng thái trong cùng 1 bảng
Vườn cây ăn quả (task 49) có trạng thái quả chín / chưa có quả, nên mọi cây ăn quả (khế, xoài, nhãn, ổi, bưởi, đu đủ, chuối, táo, cam, cây vàng) thay dòng Object bằng:
```
Object: <MÔ TẢ CÂY> shown in TWO STATES with the IDENTICAL tree shape (same trunk, branches and canopy, only fruit differs):
- State A "fruiting": <mô tả quả/hoa>.
- State B "bare": exactly the same tree with NO fruit and no flowers.
```
và layout hàng trên: 3/4 State A (trái) + 3/4 State B (phải); hàng dưới: FRONT + SIDE của State A.
Cây đã dựng bằng code (đu đủ, chuối) không cần ảnh mới: quả là phần rời, tắt được bằng code.
