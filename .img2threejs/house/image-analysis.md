# Image analysis — Khu nhà nông trại (reference.png + views.png)

## L1 Identification
- Work type: stylized low-poly diorama tile of a Vietnamese rural house corner (nhà cấp 4 + sân gạch). Classification: architectural set / furnishing group. primaryDomain: object. Confidence 0.95.

## L2 Form & silhouette
- Footprint: flat cuboid base tile 20 m (lateral X) × 16 m (depth Z), ~0.4 m thick, grass top, soil side band.
- Dominant volumes: house = cuboid body (≈7 × 4.5 × 2.8 m) + gable roof (two inclined planes, ridge along X, peak ≈5 m); tree = cylinder trunk + clustered sphere canopy (≈6 m tall, crown Ø ≈5 m); 2 banana plants = slim cylinders + radial leaf cards (≈4.5 m).
- Symmetry: house front bilateral about its door axis; diorama asymmetric (tree front-left, jars/banana right). Shape language: geometric architecture + organic vegetation, rounded/chunky edges.

## L3 Decomposition
- Macro: base tile · house · brick courtyard + walkway · starfruit tree · seating set · banana clump · jar pair · front fence pair · flower beds.
- Meso: house → stone plinth band, plaster walls, 2 gable ends, roof (tile rows, ridge cap, end flares), double door + frame + 2 ring knockers, 2 front windows with shutters + tile awnings, 1 side window + awning, 3-step stone stair. Tree → trunk with root flare, 4–5 branch forks, ~12 leaf clusters, ~20 star fruits. Seating → table, back bench, stool, tea set (pot + 3 cups). Fence → posts + 2 rails + pointed pickets; gap aligned with walkway. Potted shrubs ×2 flanking the walkway gap.
- Micro: brick bond pattern on courtyard, roof tile scallop rows, plinth stone blocks, small rocks, grass tufts, flowers (white/pink/yellow), door knockers.

## L4 Spatial relationships
- <house, sits-on, base tile> back-center, front facing +Z; <stair, butt, house front at door>; <courtyard, flush-with, base top, in front of stair, spans ≈12 × 6 m>; <walkway, extends, courtyard → front edge, width ≈2.5 m, centered under door>.
- <tree, embedded-in, base front-left behind fence>; <seating, under, tree canopy, on grass edge of courtyard>; <jars, on, courtyard right-back corner against house>; <banana, behind, house right side>.
- <fence segments, along, front edge, split by walkway gap>; <flower beds, behind, fences>; <pots, at, walkway gap ends>.

## L5/L6 Materials & color (albedo, no baked light)
- Roof tile: dielectric, roughness 0.7, saturated orange-red (#E06A3A); ridge slightly darker.
- Walls: matte plaster, warm yellow (#E9B64A), roughness 0.9. Plinth: grey stone (#9A958A), roughness 0.9.
- Wood (doors, shutters, fence, furniture, trunk): dielectric, roughness 0.8, mid brown (#8A5A34) / fence light brown (#B07A45).
- Courtyard brick: terracotta (#D9734F), roughness 0.85, bond pattern relief.
- Foliage: leaf green (#6FA83A), banana lighter (#8CC63F); fruit yellow (#F2D23A).
- Jars: glossy glaze dark red-brown (#7A3A1E), roughness 0.25. Tea set: white porcelain, roughness 0.3.
- Grass top #7DBE3A, soil side #8A5A34.

## L7 Identity features
- Red-orange scalloped tile roof with ridge cap; yellow plaster + grey stone plinth; central double wood door; shuttered windows with tiny tile awnings; brick courtyard + straight walkway to a fence gap; starfruit tree with yellow star fruits shading a tea table; two glazed jars; banana plants behind house.

## L8 Uncertainty
- Back side of house and behind-tree area hidden (views.png side view shows only a plain gable end + 1 window). Rear wall assumed plain plaster. Banana leaf count/attachment approximate. Star-fruit cross-section shown only as blobs — will be stylized 5-ridge prism.
- Output is stylized low-poly, approximate; must also run at game scale inside a larger scene (budget ≤ ~30k triangles for the tile).
