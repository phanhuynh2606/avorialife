# Image analysis — Tiệm Gội Đầu (Vietnamese neighborhood hair-wash salon)

Reference: 4-view turnaround sheet (views/front.png = primary, q34/side/back = secondary views).

## L1 Identification
- Work type: single-storey street-side hair-washing salon kiosk (tiệm gội đầu). Class: small commercial building / furnished diorama. primaryDomain: object. Confidence 0.95.

## L2 Form & silhouette
- Bounding volume ≈ cuboid 3.0 m (W) × 2.7 m (H to parapet) × 3.0 m (D), signboard adds 0.55 m above. Bilateral symmetry of the shell along the front-back axis (interior asymmetric).
- Shape language geometric (cuboid shell, slab roof, extruded cornice bands); organic only in plants and the chair.

## L3 Decomposition
- Macro: shell (3 walls + floor plinth), roof slab + cornice band, front opening frame (2 pilasters + lintel), roll-up shutter, striped awning, signboard, interior furniture set, exterior props.
- Meso: tiled plinth course; green cornice band (2 tiers); breeze-block vent (side wall); awning stripes (10) with scalloped valance + 2 iron brackets; shutter slats; shampoo station (basin + pedestal + faucet); reclining chair (base, seat, back, footrest, armrests); wall mirror (wood frame); wall shelf (2 boards, bottles, towels); wall clock; hanging fern basket; trolley cart (2 tiers, 4 posts); exterior: plastic stool, potted plant.
- Micro: bottle caps/pumps, clock hands, slat ribs, tile joints, stains/moss on stucco.

## L4 Spatial relationships
- <roof slab, rests-on, shell walls> butt; <cornice band, wraps, roof edge> overlap; <signboard, mounted-on, roof slab front> butt (2 posts).
- <awning, attached-to, front lintel> via 2 iron brackets, slopes down/out ~25°.
- <shutter roll, embedded-in, top of opening>, shutter half-raised (covers top ~25% of opening).
- <basin, attached-to, back wall> left of center; <chair, abuts, basin> headrest into basin, chair runs parallel to back wall toward +x.
- <mirror, mounted-on, back wall> above basin; <clock, mounted-on, back wall> upper right; <shelf, mounted-on, back wall> right; <fern basket, hangs-from, ceiling> front-left inside opening; <trolley, stands-on, floor> left of basin.
- <stool, stands-on, plinth> outside right; <potted plant, stands-on, plinth> outside right corner.

## L5 Materials (PBR)
- Stucco walls: albedo cream #ecd9ae, roughness 0.9, dielectric, weathering stains (mossy green, darker cream) at base.
- Cornice/trim: sage green #8fae86 painted plaster, roughness 0.8.
- Plinth/floor: terracotta tile #c96a4a, roughness 0.7, grout lines.
- Shutter: mint green painted steel #7fae95, roughness 0.5, metalness 0.3.
- Awning: canvas, alternating #e37d86 / #f6e8cf, roughness 0.85.
- Signboard: cream panel #f2e2c4 with wood frame #8a4e2b.
- Leather chair: brown #8a4e36, roughness 0.45. Basin: white ceramic #f4f2ec roughness 0.2. Faucet chrome #b9bec2 metalness 1 roughness 0.25.
- Stool: blue plastic #6f8fd8 roughness 0.4. Pots terracotta #b8613a. Foliage green #5f9a3c.

## L6 Color & finish
- Overall warm palette: cream/sage/terracotta with pink accent awning; matte finishes except ceramic basin and chrome.

## L7 Identity-defining features
- Pink/cream striped scalloped awning; half-raised mint shutter; reclining shampoo chair + white basin; wall mirror; colorful shampoo bottle row + folded towels; round wall clock; hanging fern; blue plastic stool + potted plant outside; blank signboard on roof; breeze-block vent on side wall.

## L8 Uncertainty
- Interior ceiling hidden; back wall exterior shows no door (back view) — assume solid. Floor tile pattern partly occluded by furniture. Exact depth of interior inferred from 3/4 view (~2.6 m clear).
- In-game placement: the building replaces a 4 m-wide nhà ống lot ground floor → width scaled to 4 m frontage; upper floors stay the existing nhà ống (outside this reconstruction scope).
