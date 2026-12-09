from pathlib import Path

from src.scanner import (
    parse_guidance_page,
    parse_sitemap,
    robots_allows,
    same_origin_links,
    stale_reference_findings,
    validate_ai_comparison,
)
from src.worker import create_app


def test_health_endpoint_describes_safe_prototype():
    response = create_app(testing=True).test_client().get("/api/health")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["service"] == "clarityscan"
    assert payload["human_verification_required"] is True


def test_local_summary_is_honest_and_scoped():
    response = create_app(testing=True).test_client().get("/api/local/summary")
    payload = response.get_json()
    assert response.status_code == 200
    assert payload["university"] == "Metropolia University of Applied Sciences"
    assert payload["registered_pages"] == 8
    assert "Live scan data" in payload["disclaimer"]


def test_local_preview_uses_empty_results_not_fake_findings():
    client = create_app(testing=True).test_client()
    assert client.get("/api/status").get_json()["local_preview"] is True
    assert len(client.get("/api/sources").get_json()["sources"]) == 8
    assert client.get("/api/findings").get_json()["findings"] == []
    assert client.get("/api/scans").get_json()["scans"] == []
    response = client.post("/api/scan")
    assert response.status_code == 501
    assert "deployed Cloudflare Worker" in response.get_json()["error"]


def test_spa_routes_serve_clarityscan_shell():
    client = create_app(testing=True).test_client()
    for path in (
        "/",
        "/universities/metropolia",
        "/findings",
        "/findings/F-104",
        "/sources",
        "/history",
        "/method",
    ):
        response = client.get(path)
        assert response.status_code == 200
        assert b"ClarityScan" in response.data


def test_frontend_assets_use_live_api_and_required_boundaries():
    root = Path(__file__).parents[1]
    javascript = (root / "public/assets/app.js").read_text()
    method_text = "Human verification always required"
    assert "Metropolia University of Applied Sciences" in javascript
    assert "Choose a university" in javascript
    assert 'api("/api/scan"' in javascript
    assert "fake" not in javascript.lower()
    assert method_text in (root / "public/index.html").read_text()


def test_guidance_parser_preserves_text_links_and_contacts():
    parsed = parse_guidance_page(
        """<html><head><title>Student services</title></head><body>
        <main><p>Contact help@example.fi for guidance.</p>
        <a href='/en/next'>Next page</a><script>ignore me</script></main>
        </body></html>""",
        "https://example.fi/en/start",
    )
    assert parsed.title == "Student services"
    assert "ignore me" not in parsed.text
    assert parsed.emails == ["help@example.fi"]
    assert parsed.links == ["https://example.fi/en/next"]
    assert len(parsed.content_hash) == 64


def test_robots_policy_respects_disallowed_paths():
    robots = "User-agent: *\nDisallow: /admin/\nAllow: /en/\n"
    assert robots_allows(robots, "https://example.fi/en/guidance") is True
    assert robots_allows(robots, "https://example.fi/admin/users") is False


def test_stale_check_only_flags_explicit_current_claim():
    findings = stale_reference_findings(
        "The current academic year is 2024-2025. Historical archive: 2020-2021.",
        current_year=2026,
    )
    assert len(findings) == 1
    assert findings[0]["method"] == "deterministic_date_check"
    assert stale_reference_findings("Archive for academic year 2024-2025.", 2026) == []


def test_link_check_scope_is_same_origin_and_bounded():
    links = [f"https://example.fi/page-{index}" for index in range(20)]
    links.append("https://outside.example/page")
    scoped = same_origin_links("https://example.fi/start", links, limit=5)
    assert len(scoped) == 5
    assert all(link.startswith("https://example.fi/") for link in scoped)


def test_sitemap_parser_keeps_only_metropolia_public_pages():
    pages = parse_sitemap("""<?xml version="1.0"?>
    <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
      <url><loc>https://opiskelijan.metropolia.fi/en/during-studies/language-studies</loc><lastmod>2026-01-02</lastmod></url>
      <url><loc>https://opiskelijan.metropolia.fi/fi/tapahtumat/open-house</loc></url>
      <url><loc>https://outside.example/page</loc></url>
    </urlset>""")
    assert len(pages) == 2
    assert pages[0].language == "en"
    assert pages[0].topic == "rpl"
    assert pages[0].last_modified == "2026-01-02"
    assert pages[1].content_kind == "event"


def test_ai_comparison_requires_exact_evidence_from_both_pages():
    result = {
        "relationship": "possible_conflict",
        "title": "Different processing times",
        "explanation": "The passages appear to describe the same process.",
        "confidence": 0.91,
        "quote_a": "within four working weeks",
        "quote_b": "kolmen viikon kuluessa",
    }
    validated = validate_ai_comparison(
        result,
        "The decision is made within four working weeks.",
        "Päätös tehdään kolmen viikon kuluessa.",
    )
    assert validated is not None
    assert validated["confidence"] == 0.91

    unsupported = {**result, "quote_b": "a quotation not present on the page"}
    assert validate_ai_comparison(unsupported, "within four working weeks", "kolmen viikon kuluessa") is None


def test_ai_comparison_rejects_non_findings_and_invalid_confidence():
    base = {
        "title": "No actionable issue",
        "explanation": "The wording differs but the instructions agree.",
        "confidence": 0.8,
        "quote_a": "same action",
        "quote_b": "sama toiminto",
    }
    assert validate_ai_comparison(
        {**base, "relationship": "no_issue"}, "same action", "sama toiminto"
    ) is None
    assert validate_ai_comparison(
        {**base, "relationship": "possible_omission", "confidence": "NaN"},
        "same action",
        "sama toiminto",
    ) is None
