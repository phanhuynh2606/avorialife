import json
from pathlib import Path
import runpy
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


class OsmImportTest(unittest.TestCase):
    def test_trims_only_parallel_part_within_ten_metres(self):
        from hanoi_alleys import without_parallel_sidewalk
        from shapely.geometry import LineString
        from shapely.strtree import STRtree

        streets = STRtree([LineString([(0, 0), (60, 0)])])
        alley = LineString([(3, 4), (30, 4), (30, 20)])
        remaining = without_parallel_sidewalk(alley, streets)
        self.assertEqual(len(remaining), 1)
        self.assertTrue(remaining[0].equals(LineString([(30, 4), (30, 20)])))
        self.assertEqual(without_parallel_sidewalk(LineString([(3, 4), (30, 4), (30, 11)]), streets), [])
        self.assertIsNone(without_parallel_sidewalk(LineString([(3, 10), (30, 10)]), streets))

    def test_alley_names_use_branch_parent_and_street_side(self):
        from hanoi_alleys import assign_names, line_of

        road = lambda id, coords, **tags: {"id": id, "line": [{"x": x, "y": y} for x, y in coords], **tags}
        street = road(1, [(0, 0), (80, 0)], name="Phố Hàng Bạc")
        left = road(2, [(16, 0), (16, -20)], kind="ngo")
        right = road(3, [(16, 0), (16, 20)], kind="ngo")
        branch = road(4, [(16, -8), (11, -8)], kind="ngach")
        assign_names([left, right, branch], [(street, line_of(street))], [])
        self.assertEqual(left["name"], "Ngõ 5 Hàng Bạc")
        self.assertEqual(right["name"], "Ngõ 6 Hàng Bạc")
        self.assertEqual(branch["name"], "Ngách 3 / Ngõ 5 Hàng Bạc")

    def test_alley_geometry_filters(self):
        from hanoi_alleys import has_no_houses_alongside, legs, turns_cleanly
        from shapely.geometry import LineString, box
        from shapely.strtree import STRtree

        self.assertTrue(turns_cleanly(legs(LineString([(0, 0), (5, 0), (5, 5), (0, 5)]))))
        self.assertFalse(turns_cleanly(legs(LineString([(0, 0), (5, 0), (5, 5), (10, 5)]))))
        self.assertFalse(turns_cleanly(legs(LineString([(0, 0), (5, 0), (5.5, 0.1)]))))

        alley = LineString([(0, 0), (100, 0)])
        self.assertTrue(has_no_houses_alongside(alley, STRtree([box(0, 9, 100, 14)])))
        self.assertTrue(has_no_houses_alongside(alley, STRtree([box(0, 4, 20, 6)])))
        self.assertFalse(has_no_houses_alongside(alley, STRtree([box(0, 4, 40, 6)])))
        self.assertFalse(has_no_houses_alongside(alley, STRtree([box(0, -6, 40, -4)])))

    def test_parallel_sidewalk_filter(self):
        from shapely.geometry import LineString
        from shapely.strtree import STRtree

        filter_sidewalk = runpy.run_path(str(Path(__file__).with_name("import-osm-vector-tile.py")))["is_parallel_sidewalk"]
        streets = [LineString([(0, 0), (100, 0)]), LineString([(0, 1), (100, 1)])]
        tree = STRtree(streets)
        self.assertTrue(filter_sidewalk(LineString([(0, 10), (61, 10), (61, 48)]), streets, tree))
        self.assertFalse(filter_sidewalk(LineString([(0, 10), (59, 10), (59, 51)]), streets, tree))
        self.assertFalse(filter_sidewalk(LineString([(15, -10), (15, 10)]), streets, tree))

    def test_shared_node_splits_way_and_footprint_stays_closed(self):
        with TemporaryDirectory() as directory:
            source = Path(directory) / "sample.osm"
            output = Path(directory) / "city.json"
            source.write_text(
                """<osm version="0.6">
<node id="1" lat="15.87" lon="108.32"/>
<node id="2" lat="15.87" lon="108.321"/>
<node id="3" lat="15.87" lon="108.322"/>
<node id="4" lat="15.871" lon="108.321"/>
<way id="10"><nd ref="1"/><nd ref="2"/><nd ref="3"/><tag k="highway" v="residential"/><tag k="sidewalk" v="both"/></way>
<way id="11"><nd ref="4"/><nd ref="2"/><tag k="highway" v="footway"/></way>
<way id="12"><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="2"/><tag k="building" v="house"/></way>
</osm>""",
                encoding="utf-8",
            )
            subprocess.run(
                [sys.executable, str(Path(__file__).with_name("import-osm-city.py")),
                 str(source), str(output), "--city-id", "test"],
                check=True,
            )
            city = json.loads(output.read_text(encoding="utf-8"))

        segments = city["roadNetwork"]["segments"]
        self.assertEqual(len(segments), 3)
        self.assertTrue(all("node/2" in (s["from"], s["to"]) for s in segments))
        self.assertEqual(segments[0]["tags"]["sidewalk"], "both")
        outline = city["buildings"][0]["outline"]
        self.assertEqual(outline[0], outline[-1])
        self.assertGreater(segments[0]["length"], 100)


if __name__ == "__main__":
    unittest.main()
