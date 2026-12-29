import json
import subprocess
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

if __package__:
    from . import catalog
else:
    import catalog


ROOT = Path(__file__).resolve().parents[2]


class CatalogTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.output = Path(temp.name) / "assets"
        subprocess.run(
            [sys.executable, ROOT / "android/tools/catalog.py", cls.output],
            cwd=temp.name, check=True,
        )
        cls.catalog = json.loads((cls.output / "catalog.json").read_text(encoding="utf-8"))

    def test_home_shows_web_identity_and_dashboard_copy(self):
        home = self.catalog["home"]
        self.assertEqual(home["greeting"], "Hello, I’m Andrew.")
        self.assertEqual(home["role"], "AI-native software engineer.")
        self.assertTrue(home["intro"].startswith("I build and improve"))
        self.assertIn("10+ years", home["about"])
        self.assertIn("Mobile is home turf.", home["skills"])
        self.assertIn("verified release", home["work"])
        self.assertIn("I’m open to engineering leadership", home["contact"])

    def test_home_projects_and_highlights_resolve_offline_in_web_order(self):
        home = self.catalog["home"]
        self.assertEqual(home["projects"], ["Bitcoin.com Wallet", "ITVX", "OCBC Business"])
        titles = [p["title"] for p in self.catalog["projects"]]
        for title in home["projects"]:
            self.assertEqual(titles.count(title), 1)
        current = json.loads((ROOT / "assets/data/current-work.json").read_text(encoding="utf-8"))
        self.assertEqual(home["stamp"], current["updated"])
        self.assertEqual(home["highlights"], [
            {"label": item["title"], "route": "post/" + Path(item["href"]).stem}
            for item in current["items"]
        ])
        routes = {"post/" + p["slug"] for p in self.catalog["posts"]}
        for link in home["highlights"]:
            self.assertIn(link["route"], routes)

    def test_home_rejects_unbundled_destinations(self):
        titles = [p["title"] for p in self.catalog["projects"]]
        slugs = {p["slug"] for p in self.catalog["posts"]}
        with self.assertRaisesRegex(ValueError, "Bitcoin.com Wallet"):
            catalog.overview([], slugs)
        with self.assertRaisesRegex(ValueError, "/blog/"):
            catalog.overview(titles, set())

    def test_all_projects_and_dossiers_resolve_offline(self):
        expected = json.loads((ROOT / "blog/posts.json").read_text(encoding="utf-8"))
        posts = {p["slug"]: p for p in self.catalog["posts"]}
        self.assertEqual(list(posts), [p["slug"] for p in expected])
        projects = self.catalog["projects"]
        self.assertEqual(len({p["title"] for p in projects}), 18)
        for project in projects:
            urls = [link["url"] for link in project["links"]]
            self.assertEqual(len(set(urls)), len(urls))
            for url in urls:
                dest = urlsplit(url)
                self.assertEqual(dest.scheme, "https")
                if dest.hostname == "ac-opensource.github.io" and dest.path.startswith("/blog/"):
                    self.assertIn(Path(dest.path).stem, posts)
        wallet = posts["case-study-bitcoin-wallet-multichain-android-systems"]
        self.assertTrue(any("public-safe" in b["text"] for b in wallet["blocks"]))

    def test_role_briefs_link_to_bundled_evidence(self):
        briefs = self.catalog["briefings"]
        self.assertEqual(len({b["name"] for b in briefs}), 4)
        routes = {"post/" + p["slug"] for p in self.catalog["posts"]}
        if any(p["group"] == "Public" for p in self.catalog["projects"]):
            routes.add("public")
        for brief in briefs:
            self.assertEqual(len(brief["sections"]), 3)
            self.assertEqual(len(brief["links"]), 2)
            for link in brief["links"]:
                self.assertIn(link["route"], routes)

    def test_images_and_article_formatting(self):
        screens = [path for p in self.catalog["projects"] for path in p["images"]]
        blocks = [block for post in self.catalog["posts"] for block in post["blocks"]]
        photos = [block["text"] for block in blocks if block["type"] == "image"]
        self.assertGreaterEqual(len(screens), 22)
        self.assertGreaterEqual(len(photos), 3)
        for asset in photos + screens:
            self.assertGreater((self.output / asset).stat().st_size, 0)
        self.assertTrue(any(b["type"] == "code" and "\n" in b["text"] for b in blocks))

    def test_project_images_keep_their_web_descriptions_in_gallery_order(self):
        projects = self.catalog["projects"]
        for project in projects:
            descriptions = project["imageDescriptions"]
            self.assertEqual(len(descriptions), len(project["images"]))
            self.assertTrue(all(alt.strip() for alt in descriptions))
        itvx = next(p for p in projects if p["title"] == "ITVX")
        shots = {
            "img_itvx_library.webp": "ITVX Android app Top Picks browsing screen",
            "img_itvx_live.webp": "ITVX Android app live Six Nations screen",
            "img_itvx_home.webp": "ITVX Android app home screen with streaming series and premium picks",
        }
        work = (ROOT / "work.html").read_text(encoding="utf-8")
        order = sorted(shots, key=work.index)
        self.assertEqual([Path(src).name for src in itvx["images"]], order)
        self.assertEqual(itvx["imageDescriptions"], [shots[name] for name in order])

    def test_vector_figures_keep_all_source_labels_and_values(self):
        figures = [b for post in self.catalog["posts"] for b in post["blocks"] if b["type"] == "figure"]
        self.assertGreaterEqual(len(figures), 4)

        def labels(file):
            return [" ".join("".join(n.itertext()).split()) for n in ET.parse(file).iter("{http://www.w3.org/2000/svg}text")]

        for block in figures:
            name = Path(block["text"]).with_suffix(".svg").name
            self.assertTrue(block["alt"])
            source = labels(ROOT / "blog/images" / name)
            self.assertTrue(source)
            self.assertEqual(source, labels(self.output / "vectors" / name))

    def test_inline_links_keep_their_labels_in_order(self):
        links = []
        for post in self.catalog["posts"]:
            for block in post["blocks"]:
                start = 0
                for link in block.get("links", []):
                    self.assertEqual(urlsplit(link["url"]).scheme, "https")
                    start = block["text"].index(link["label"], start) + len(link["label"])
                    links.append(link["url"])
        self.assertGreaterEqual(len(links), 7)
        self.assertIn("https://www.nimh.nih.gov/health/find-help", links)
        self.assertIn("https://ac-opensource.github.io/", links)

    def test_resume_excludes_contact_details(self):
        resume = self.catalog["resume"]
        self.assertEqual(set(resume), {"summary", "skills", "experience"})
        for role in resume["experience"]:
            self.assertEqual(set(role), {"title", "company", "dates", "bullets"})


if __name__ == "__main__":
    unittest.main()
