import argparse
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from shutil import copyfile
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree as ET
from xml.etree.ElementTree import TreeBuilder
from textwrap import wrap


ROOT = Path(__file__).resolve().parents[2]
SITE = "https://ac-opensource.github.io"
GROUPS = {"work-case": "Production", "work-archive-card": "Archive", "work-public-card": "Public"}
BLOCKS = {
    "h2": "heading", "h3": "heading", "p": "paragraph", "li": "bullet",
    "blockquote": "quote", "pre": "code", "figcaption": "paragraph",
}


class Sections(HTMLParser):
    def __init__(self, path, match):
        super().__init__()
        self.match = match
        self.builder = TreeBuilder()
        self.root = self.builder.start("root", {})
        self.depth = 0
        self.feed(path.read_text(encoding="utf-8"))
        self.close()
        if self.depth or not len(self.root):
            raise ValueError(f"Missing or incomplete content in {path}")
        self.builder.end("root")
        self.builder.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if self.depth or self.match(attrs):
            self.builder.start(tag, attrs)
            self.depth += 1
            if tag in {"br", "hr", "img", "source", "wbr"}:
                self.handle_endtag(tag)

    def handle_startendtag(self, tag, attrs):
        depth = self.depth
        self.handle_starttag(tag, attrs)
        if self.depth > depth:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if self.depth:
            self.builder.end(tag)
            self.depth -= 1

    def handle_data(self, data):
        if self.depth:
            self.builder.data(data)


def text(node):
    return " ".join("".join(node.itertext()).split())


def asset(src, folder, out):
    path = Path(urlsplit(src).path)
    expected = "/assets/images/work" if folder == "work" else "/blog/images"
    if str(path.parent) != expected or path.suffix not in {".jpg", ".jpeg", ".webp", ".png"}:
        raise ValueError(f"Unexpected image source: {src}")
    target = Path(folder) / path.name
    (out / folder).mkdir(parents=True, exist_ok=True)
    copyfile(ROOT / path.relative_to("/"), out / target)
    return target.as_posix()


def projects(out):
    entries = Sections(ROOT / "work.html", lambda attrs: "data-portfolio-entry" in attrs)
    for article in entries.root:
        title = text(article.find(".//h3"))
        group, = [GROUPS[key] for key in article.get("class").split() if key in GROUPS]
        domain, = [text(span) for span in article.iter("span")
                   if {"work-eyebrow", "work-archive-card__domain"}.intersection(span.get("class", "").split())]
        paragraphs = [text(p) for p in article.iter("p")]
        images = []
        descriptions = []
        for image in article.iter("img"):
            src = image.get("src")
            name = Path(urlsplit(src).path).name
            if not name.startswith("ic_") and not name.endswith(".svg"):
                images.append(asset(src, "work", out))
                descriptions.append(image.get("alt", "").strip())
        links = {}
        for a in article.iter("a"):
            url = urljoin(SITE, a.attrib["href"])
            label = text(a) or a.get("aria-label")
            parsed = urlsplit(url)
            if not label or parsed.scheme != "https" or not parsed.hostname:
                raise ValueError(f"Invalid project link for {title}: {url}")
            links[url] = {"label": label, "url": url}
        if not (title and domain and paragraphs and links):
            raise ValueError(f"Incomplete project: {title}")
        yield dict(title=title, group=group, domain=domain, paragraphs=paragraphs,
                   images=images, imageDescriptions=descriptions, links=list(links.values()))


def diagram(path, vectors):
    if str(path.parent) != "/blog/images" or not re.fullmatch("[a-zA-Z0-9_-]+[.]svg", path.name):
        raise ValueError(f"Unexpected vector source: {path}")
    ns = "http://www.w3.org/2000/svg"
    ET.register_namespace("", ns)
    svg = ET.parse(ROOT / path.relative_to("/"))
    chart = path.stem
    note_width = {"emergenetics-thinking-mix": 30, "emergenetics-behavior-percentiles": 68,
                  "harrison-trait-snapshot": 66}.get(chart)
    for item in svg.iter():
        if item.get("font-family"):
            item.set("font-family", item.get("font-family").split(",")[0])
        if item.tag == f"{{{ns}}}style" and item.text:
            item.text = re.sub(r"font: (\d+) (\d+px) '([^']+)'[^;]*;",
                               r"font-weight: \1; font-size: \2; font-family: '\3';", item.text)
        if item.tag == f"{{{ns}}}rect":
            if chart == "harrison-trait-snapshot" and item.get("height") == "54":
                item.set("height", "70")
            if (chart == "harrison-trait-snapshot" and item.get("x") == "320" or
                    chart == "emergenetics-behavior-percentiles" and item.get("x") == "430"):
                item.set("width", str(float(item.get("width")) * .88))
        if item.tag == f"{{{ns}}}text" and "→" in text(item):
            item.set("style", "font-family: sans-serif")
        if item.tag == f"{{{ns}}}text" and note_width:
            if chart == "emergenetics-thinking-mix" and item.get("letter-spacing"):
                item.set("font-size", "20")
                item.set("letter-spacing", "1")
            if len(text(item)) > 60:
                lines = wrap(text(item), width=note_width)
                y = 26 if chart == "harrison-trait-snapshot" else int(item.get("y"))
                item.text = None
                for i, line in enumerate(lines):
                    ET.SubElement(item, f"{{{ns}}}tspan", x=item.get("x"), y=str(y + 28*i)).text = line + " "
    svg.write(vectors / path.name, encoding="utf-8")
    return f"figures/{path.stem}.png"


def inline_links(node, value):
    cursor = 0
    for link in node.iter("a"):
        label = text(link)
        url = urljoin(SITE, link.get("href", ""))
        destination = urlsplit(url)
        if not label or destination.scheme != "https" or not destination.hostname:
            raise ValueError(f"Unexpected article link: {url}")
        cursor = value.index(label, cursor) + len(label)
        yield {"label": label, "url": url}


def blocks(node, out, vectors):
    for child in node:
        if child.tag == "img":
            src = child.attrib["src"]
            alt = child.get("alt", "")
            if src.endswith(".svg"):
                yield dict(type="figure", text=diagram(Path(src), vectors), alt=alt)
            else:
                yield dict(type="image", text=asset(src, "photos", out), alt=alt)
        elif child.tag == "div" and child.find("br") is not None:
            child.find("br").text = " — "
            yield dict(type="paragraph", text=text(child))
        elif child.tag in BLOCKS:
            value = "".join(child.itertext()).strip("\n") if child.tag == "pre" else text(child)
            if value:
                block = dict(type=BLOCKS[child.tag], text=value)
                links = list(inline_links(child, value))
                if links:
                    block["links"] = links
                yield block
        else:
            yield from blocks(child, out, vectors)


def select(obj, *keys):
    return {key: obj[key] for key in keys}


def post_route(href, slugs):
    slug = Path(href).stem
    if slug not in slugs or href != f"/blog/{slug}.html":
        raise ValueError(f"Unknown post destination: {href}")
    return f"post/{slug}"


def overview(titles, slugs):
    page = Sections(ROOT / "index.html", lambda attrs:
                    "data-identity-hero" in attrs or "data-preview" in attrs or
                    attrs.get("data-facet-detail") in {"projects", "threads"}).root
    hero, = page.findall("header")
    intro, = [text(p) for p in hero.findall("p") if "eyebrow" not in p.get("class", "").split()]
    heading = hero.find("h1")
    line_break, = heading.findall("br")
    role = line_break.tail.strip()
    heading.remove(line_break)
    previews = {a.get("data-preview"): text(a.find("p")) for a in page.findall("./article[@data-preview]")}
    featured = page.find("./article[@data-facet-detail='projects']")
    threads = page.find("./article[@data-facet-detail='threads']")
    links = "./div[@role='group']/a"
    selected = [text(a.find("strong")) for a in featured.findall(links)]
    for title in selected:
        if titles.count(title) != 1:
            raise ValueError(f"Missing or ambiguous homepage project: {title}")
    highlights = [dict(label=text(a.find("strong")), route=post_route(a.attrib["href"], slugs))
                  for a in threads.findall(links)]
    home = dict(greeting=text(heading), role=role, intro=intro,
                about=previews["about"], skills=previews["profile"], work=previews["work"],
                contact=previews["contact"], stamp=threads.find("./div/p/time").attrib["datetime"],
                projects=selected, highlights=highlights)
    if not all(home.values()) or not all(link["label"] for link in highlights):
        raise ValueError("Incomplete homepage overview")
    return home


def briefings(slugs):
    path = ROOT / "work.html"
    presets = Sections(path, lambda attrs: "data-brief-preset" in attrs)
    panels = Sections(path, lambda attrs: "data-brief-panel" in attrs)
    titles = {a.get("data-brief-preset"): text(a.find("strong")) for a in presets.root}
    for panel in panels.root:
        key = panel.get("data-brief-panel")
        sections = [dict(label=text(row.find("span")), title=text(row.find("h4")), text=text(row.find("p")))
                    for row in panel.findall("./div/div")]
        links = []
        for a in panel.findall("./footer/a"):
            href = a.attrib["href"]
            route = "public" if href == "#public-builds" else post_route(href, slugs)
            links.append(dict(label=a.text.strip(), route=route))
        if not sections or not links:
            raise ValueError(f"Incomplete briefing: {key}")
        yield dict(name=titles.pop(key), title=text(panel.find("./header/h3")),
                   summary=text(panel.find("./header/p")), sections=sections, links=links)
    if titles:
        raise ValueError(f"Missing briefings: {sorted(titles)}")


def load(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def posts(out, vectors):
    for item in load("blog/posts.json"):
        post = select(item, "slug", "title", "summary", "date", "readingTime", "topics")
        slug = post["slug"]
        if not re.fullmatch("[a-z0-9-]+", slug):
            raise ValueError(f"Invalid blog slug: {slug}")
        body, = Sections(ROOT / "blog" / f"{slug}.html", lambda attrs: attrs.get("id") == "post-body").root
        post["blocks"] = list(blocks(body, out, vectors))
        if not post["blocks"]:
            raise ValueError(f"Empty blog entry: {slug}")
        yield post


def build(out, vector_dir=None):
    vectors = vector_dir or out / "vectors"
    vectors.mkdir(parents=True, exist_ok=True)
    about = load("assets/data/about-snapshot.json")
    resume = load("assets/data/resume-android.json")
    articles = list(posts(out, vectors))
    slugs = {p["slug"] for p in articles}
    work = list(projects(out))
    catalog = {
        "home": overview([p["title"] for p in work], slugs),
        "projects": work,
        "posts": articles,
        "briefings": list(briefings(slugs)),
        "about": {key: about[key]["body"] for key in ("professional", "personal")},
        "resume": {
            "summary": resume["summary"],
            "skills": [select(skill, "label", "items") for skill in resume["skills"]],
            "experience": [select(job, "title", "company", "dates", "bullets") for job in resume["experience"]],
        },
    }
    out.mkdir(parents=True, exist_ok=True)
    (out / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--vectors", type=Path)
    args = parser.parse_args()
    build(args.output, args.vectors)
