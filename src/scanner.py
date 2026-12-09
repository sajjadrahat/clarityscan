from __future__ import annotations

import hashlib
import math
import re
from dataclasses import dataclass
from html.parser import HTMLParser
from urllib.parse import unquote, urljoin, urlparse
from urllib.robotparser import RobotFileParser
from xml.etree import ElementTree

SCANNER_USER_AGENT = "ClarityScan/0.1 (+https://clarityscan.sajjadrahat.com/method)"

SOURCE_SEEDS = [
    {
        "id": "met-rpl-en",
        "university_id": "metropolia",
        "title": "Recognition of prior learning",
        "url": "https://opiskelijan.metropolia.fi/en/during-studies/plan-your-studies/recognition-of-prior-learning",
        "language": "en",
        "topic": "rpl",
    },
    {
        "id": "met-rpl-fi",
        "university_id": "metropolia",
        "title": "Aiempien opintojen ja osaamisen hyväksiluku",
        "url": "https://opiskelijan.metropolia.fi/fi/opintojen-suorittaminen/opintojen-suunnittelu/ahot",
        "language": "fi",
        "topic": "rpl",
    },
    {
        "id": "met-study-guidelines-en",
        "university_id": "metropolia",
        "title": "Study guidelines",
        "url": "https://opiskelijan.metropolia.fi/en/guidelines-and-practises/rules-and-regulations/study-guidelines",
        "language": "en",
        "topic": "regulations",
    },
    {
        "id": "met-degree-regulations-en",
        "university_id": "metropolia",
        "title": "Degree regulations",
        "url": "https://opiskelijan.metropolia.fi/en/guidelines-and-practises/rules-and-regulations/degree-regulations",
        "language": "en",
        "topic": "regulations",
    },
    {
        "id": "met-registration-en",
        "university_id": "metropolia",
        "title": "Course registration schedule",
        "url": "https://opiskelijan.metropolia.fi/en/during-studies/academic-calendar/course-registration-schedule",
        "language": "en",
        "topic": "registration",
    },
    {
        "id": "met-student-services-en",
        "university_id": "metropolia",
        "title": "Student services",
        "url": "https://opiskelijan.metropolia.fi/en/study-facilities-and-tools/student-services",
        "language": "en",
        "topic": "services",
    },
    {
        "id": "met-oma-en",
        "university_id": "metropolia",
        "title": "OMA and Student desktop",
        "url": "https://opiskelijan.metropolia.fi/en/study-facilities-and-tools/oma-and-student-desktop",
        "language": "en",
        "topic": "services",
    },
    {
        "id": "met-language-en",
        "university_id": "metropolia",
        "title": "Language and communication studies",
        "url": "https://opiskelijan.metropolia.fi/en/during-studies/language-studies",
        "language": "en",
        "topic": "rpl",
    },
]


@dataclass(frozen=True)
class ParsedPage:
    title: str
    text: str
    links: list[str]
    emails: list[str]
    content_hash: str


@dataclass(frozen=True)
class SitemapPage:
    url: str
    language: str
    title: str
    topic: str
    last_modified: str | None
    content_kind: str


def _title_from_url(url: str) -> str:
    path = unquote(urlparse(url).path).rstrip("/")
    slug = path.rsplit("/", 1)[-1] if path else "Student guidance"
    return re.sub(r"[-_]+", " ", slug).strip().capitalize() or "Student guidance"


def _classify_url(url: str) -> tuple[str, str, str]:
    path = urlparse(url).path
    parts = [part for part in path.split("/") if part]
    language = parts[0] if parts and parts[0] in {"en", "fi"} else "und"
    lowered = path.lower()
    if "/events/" in lowered or "/tapahtumat/" in lowered:
        return language, "events", "event"
    topic_rules = (
        (("recognition-of-prior-learning", "/ahot", "language-studies"), "rpl"),
        (("rules-and-regulations", "study-guidelines", "degree-regulations"), "regulations"),
        (("academic-calendar", "course-registration"), "registration"),
        (("student-services", "oma-and-student-desktop", "study-facilities"), "services"),
        (("international", "exchange"), "international"),
        (("graduat", "degree"), "graduation"),
    )
    for needles, topic in topic_rules:
        if any(needle in lowered for needle in needles):
            return language, topic, "guidance"
    return language, "general", "guidance"


def parse_sitemap(xml_text: str) -> list[SitemapPage]:
    """Parse Metropolia's public sitemap into stable, deduplicated page records."""
    root = ElementTree.fromstring(xml_text)
    pages: list[SitemapPage] = []
    seen: set[str] = set()
    for url_node in root.findall("{*}url"):
        loc = url_node.find("{*}loc")
        if loc is None or not loc.text:
            continue
        url = loc.text.strip().split("#", 1)[0]
        parsed = urlparse(url)
        if parsed.scheme != "https" or parsed.netloc != "opiskelijan.metropolia.fi" or url in seen:
            continue
        seen.add(url)
        language, topic, content_kind = _classify_url(url)
        lastmod = url_node.find("{*}lastmod")
        pages.append(SitemapPage(
            url=url,
            language=language,
            title=_title_from_url(url),
            topic=topic,
            last_modified=lastmod.text.strip() if lastmod is not None and lastmod.text else None,
            content_kind=content_kind,
        ))
    return pages


class GuidanceHTMLParser(HTMLParser):
    def __init__(self, base_url: str):
        super().__init__(convert_charrefs=True)
        self.base_url = base_url
        self.title_parts: list[str] = []
        self.text_parts: list[str] = []
        self.links: list[str] = []
        self._ignored_depth = 0
        self._in_title = False
        self._main_depth = 0
        self._saw_main = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]):
        if tag in {"script", "style", "svg", "noscript"}:
            self._ignored_depth += 1
        if tag == "title":
            self._in_title = True
        if tag == "main":
            self._main_depth += 1
            self._saw_main = True
        if tag == "a":
            href = dict(attrs).get("href")
            if href and not href.startswith(("mailto:", "tel:", "javascript:", "#")):
                absolute = urljoin(self.base_url, href)
                if absolute.startswith(("http://", "https://")):
                    self.links.append(absolute)

    def handle_endtag(self, tag: str):
        if tag in {"script", "style", "svg", "noscript"} and self._ignored_depth:
            self._ignored_depth -= 1
        if tag == "title":
            self._in_title = False
        if tag == "main" and self._main_depth:
            self._main_depth -= 1

    def handle_data(self, data: str):
        if self._ignored_depth or (not self._in_title and self._main_depth == 0):
            return
        clean = " ".join(data.split())
        if not clean:
            return
        if self._in_title:
            self.title_parts.append(clean)
        self.text_parts.append(clean)


def parse_guidance_page(html: str, base_url: str) -> ParsedPage:
    parser = GuidanceHTMLParser(base_url)
    parser.feed(html)
    text = " ".join(parser.text_parts)
    text = re.sub(r"\s+", " ", text).strip()
    links = list(dict.fromkeys(parser.links))
    emails = sorted(set(re.findall(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", text, re.I)))
    return ParsedPage(
        title=" ".join(parser.title_parts).strip(),
        text=text,
        links=links,
        emails=emails,
        content_hash=hashlib.sha256(text.encode("utf-8")).hexdigest(),
    )


def robots_allows(robots_text: str, url: str, user_agent: str = SCANNER_USER_AGENT) -> bool:
    parser = RobotFileParser()
    parser.set_url(f"{urlparse(url).scheme}://{urlparse(url).netloc}/robots.txt")
    parser.parse(robots_text.splitlines())
    return parser.can_fetch(user_agent, url)


def stale_reference_findings(text: str, current_year: int) -> list[dict]:
    """Return conservative stale-reference candidates, avoiding historical context."""
    findings: list[dict] = []
    patterns = [
        r"(?:current|this) academic year[^.]{0,80}(20\d{2})\s*[-–]\s*(20\d{2})",
        r"academic year\s+(20\d{2})\s*[-–]\s*(20\d{2})\s+is the current",
    ]
    for pattern in patterns:
        for match in re.finditer(pattern, text, re.I):
            end_year = int(match.group(2))
            if end_year < current_year:
                quote = text[max(0, match.start() - 70): min(len(text), match.end() + 70)].strip()
                findings.append({
                    "type": "outdated_reference",
                    "severity": "medium",
                    "confidence": 0.99,
                    "title": f"Academic year {match.group(1)}–{match.group(2)} is presented as current",
                    "explanation": "A past academic year is explicitly described as current.",
                    "quoted_text": quote,
                    "method": "deterministic_date_check",
                })
    return findings


def same_origin_links(url: str, links: list[str], limit: int = 12) -> list[str]:
    origin = urlparse(url).netloc
    return [link for link in links if urlparse(link).netloc == origin][:limit]


def validate_ai_comparison(result: dict, text_a: str, text_b: str) -> dict | None:
    """Accept only bounded comparison results backed by exact source quotations."""
    if not isinstance(result, dict):
        return None
    relationship = result.get("relationship")
    if relationship not in {"possible_conflict", "possible_omission"}:
        return None

    quote_a = str(result.get("quote_a", "")).strip()
    quote_b = str(result.get("quote_b", "")).strip()
    title = str(result.get("title", "")).strip()
    explanation = str(result.get("explanation", "")).strip()
    if not quote_a or not quote_b or not title or not explanation:
        return None
    if quote_a not in text_a or quote_b not in text_b:
        return None

    try:
        confidence = float(result.get("confidence"))
    except (TypeError, ValueError):
        return None
    if not math.isfinite(confidence):
        return None

    return {
        "relationship": relationship,
        "title": title[:240],
        "explanation": explanation[:1200],
        "confidence": min(max(confidence, 0), 1),
        "quote_a": quote_a,
        "quote_b": quote_b,
    }
