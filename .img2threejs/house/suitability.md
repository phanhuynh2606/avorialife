# Reference suitability — reference.png

Verdict: **conditional → split** (whole tile as one target hits Reject rule "photo is a scene, not an object reference").

- Pass criteria met per object: clear silhouettes, neutral background, materials visible, multi-view sheet (views.png) for house front + side.
- Reject criterion hit for the tile as a whole: ~9 independent macro objects (house, tree, banana clump, seating set, jars, fences, pots, beds, paving) = a scene.
- Route: reconstruct one object per run. Priority: (1) house (identity of the zone, has front + side views), (2) starfruit tree, (3) jar, (4) banana plant. Layout (courtyard, walkway, fence gap, beds, placement) is authored by hand in farm.tsx from the reference, not by this pipeline.
- Waiting for user decision before continuing.
