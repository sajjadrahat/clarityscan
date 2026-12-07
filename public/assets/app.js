const app = document.querySelector("#app");
const scanLayer = document.querySelector("#scan-layer");
const toast = document.querySelector("#toast");
const menuButton = document.querySelector(".menu-button");
const METROPOLIA_LOGO = "https://www.metropolia.fi/sites/default/files/images/metropolia_s_oranssi_en.png";

const state = { status: null, sources: [], sourceTotal: 0, findings: [], scans: [] };
let refreshTimer = null;

const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
}[character]));

const formatDate = (value) => {
  if (!value) return "Not scanned yet";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en-FI", {
    dateStyle: "medium", timeStyle: "short",
  }).format(date);
};

const label = (value = "") => value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || "Something went wrong.");
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

async function loadData() {
  const [status, sources, findings, scans] = await Promise.all([
    api("/api/status"), api("/api/sources"), api("/api/findings"), api("/api/scans"),
  ]);
  state.status = status;
  state.sources = sources.sources || [];
  state.sourceTotal = Number(sources.total ?? state.sources.length);
  state.findings = findings.findings || [];
  state.scans = scans.scans || [];
  state.localPreview = Boolean(status.local_preview || sources.local_preview);
}

function navigate(path) {
  history.pushState({}, "", path);
  document.body.classList.remove("menu-open");
  render();
}

function showToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  window.setTimeout(() => { toast.hidden = true; }, 3200);
}

function errorPanel(message) {
  return `<section class="page narrow"><div class="empty-state"><span class="eyebrow">Connection issue</span><h1>Live data is unavailable.</h1><p>${escapeHtml(message)}</p><button class="button secondary" data-retry>Try again</button></div></section>`;
}

function universityMark(size = "regular") {
  return `<img class="university-logo ${size}" src="${METROPOLIA_LOGO}" alt="Metropolia University of Applied Sciences">`;
}

function universityPicker() {
  return `<div class="picker-backdrop" role="presentation">
    <section class="picker" role="dialog" aria-modal="true" aria-labelledby="picker-title">
      <span class="eyebrow">ClarityScan workspace</span>
      <h2 id="picker-title">Choose a university</h2>
      <p>Start with the institution whose public guidance you want to monitor.</p>
      <button class="university-choice active" data-open-university>
        ${universityMark("picker-logo")}
        <span><strong>Metropolia</strong><small>University of Applied Sciences</small></span>
        <span class="availability">Available</span>
      </button>
      <div class="future-list" aria-label="Future university connectors">
        <span>Aalto University <small>Later</small></span>
        <span>University of Helsinki <small>Later</small></span>
        <span>Haaga-Helia <small>Later</small></span>
      </div>
    </section>
  </div>`;
}

function renderHome() {
  document.body.dataset.page = "home";
  app.innerHTML = `<section class="home">
    <div class="home-copy">
      <span class="eyebrow">Continuous guidance quality</span>
      <h1>Clear university guidance,<br>kept that way.</h1>
      <p>ClarityScan checks official student guidance for broken links, stale references and possible inconsistencies.</p>
    </div>
  </section>${universityPicker()}`;
}

function workspaceHeader(title, description, action = true) {
  return `<header class="workspace-heading">
    <div class="university-identity">${universityMark()}<span><small>Workspace</small><strong>Metropolia</strong></span></div>
    <div class="title-row"><div><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></div>
    ${action ? '<button class="button primary" data-run-scan>Run scan</button>' : ""}</div>
  </header>`;
}

function scanStatusText(scan) {
  if (!scan) return "Ready for the first scan";
  if (scan.status === "failed") return "Last scan failed safely";
  if (scan.status === "running") return "Scan in progress";
  return `Last scan ${formatDate(scan.completed_at || scan.started_at)}`;
}

function scanProgress(scan) {
  if (!scan || !["queued", "running", "finalizing"].includes(scan.status)) return "";
  const total = Math.max(Number(scan.source_count || 0), 1);
  const processed = Number(scan.processed_count || 0);
  const percentage = Math.min(100, Math.round((processed / total) * 100));
  return `<div class="scan-progress"><div><span>Full sitemap scan</span><strong>${processed} of ${total}</strong></div><div class="progress-track"><i style="width:${percentage}%"></i></div></div>`;
}

async function renderDashboard() {
  document.body.dataset.page = "workspace";
  app.innerHTML = `<section class="page"><div class="loading">Loading live workspace…</div></section>`;
  try {
    await loadData();
    const last = state.status.last_scan;
    const open = Number(state.status.open_findings || 0);
    const checked = last ? Number(last.pages_checked || 0) : 0;
    app.innerHTML = `<section class="page">
      ${workspaceHeader("Guidance overview", "A live view of the registered Metropolia guidance pages.")}
      ${state.localPreview ? '<div class="notice">Local preview: deploy to Cloudflare to run and view real scans.</div>' : ""}
      <div class="summary-grid">
        <article><span>Scan status</span><strong>${escapeHtml(scanStatusText(last))}</strong></article>
        <article><span>Registered pages</span><strong>${Number(state.status.source_count || 0)}</strong></article>
        <article><span>Pages checked</span><strong>${checked}</strong></article>
        <article><span>Needs review</span><strong>${open}</strong></article>
      </div>
      ${scanProgress(last)}
      <section class="section-block">
        <div class="section-title"><div><span class="eyebrow">Review queue</span><h2>Latest findings</h2></div><a href="/findings" data-link>View all</a></div>
        ${findingsList(state.findings.filter((finding) => finding.status === "needs_review").slice(0, 4), true)}
      </section>
      <section class="trust-note"><strong>Evidence before conclusions.</strong><p>The scanner reports possible issues with source quotes. A person decides whether anything is actually wrong.</p></section>
    </section>`;
    if (last && ["queued", "running", "finalizing"].includes(last.status)) {
      refreshTimer = window.setTimeout(() => {
        if (location.pathname === "/universities/metropolia" || location.pathname === "/overview") renderDashboard();
      }, 8000);
    }
  } catch (error) {
    app.innerHTML = errorPanel(error.message);
  }
}

function findingsList(findings, compact = false) {
  if (!findings.length) {
    return `<div class="empty-state compact"><h3>No findings need review.</h3><p>${state.status?.last_scan ? "The latest completed scan did not create an open review item." : "Run the first scan to check the registered guidance pages."}</p></div>`;
  }
  return `<div class="finding-list">${findings.map((finding) => `
    <a class="finding-row" href="/findings/${encodeURIComponent(finding.id)}" data-link>
      <span class="severity ${escapeHtml(finding.severity)}">${escapeHtml(finding.severity)}</span>
      <span class="finding-main"><strong>${escapeHtml(finding.title)}</strong>${compact ? "" : `<small>${escapeHtml(finding.explanation)}</small>`}</span>
      <span class="finding-meta">${escapeHtml(label(finding.status))}<small>${formatDate(finding.created_at)}</small></span>
    </a>`).join("")}</div>`;
}

async function renderFindings() {
  document.body.dataset.page = "workspace";
  app.innerHTML = `<section class="page"><div class="loading">Loading findings…</div></section>`;
  try {
    await loadData();
    app.innerHTML = `<section class="page">
      ${workspaceHeader("Findings", "Possible issues generated from real source checks and evidence-constrained comparisons.")}
      <div class="filter-row" role="group" aria-label="Filter findings">
        <button class="filter active" data-filter="all">All <span>${state.findings.length}</span></button>
        <button class="filter" data-filter="needs_review">Needs review <span>${state.findings.filter((f) => f.status === "needs_review").length}</span></button>
        <button class="filter" data-filter="confirmed">Confirmed</button>
        <button class="filter" data-filter="dismissed">Dismissed</button>
      </div>
      <div id="findings-results">${findingsList(state.findings)}</div>
    </section>`;
  } catch (error) { app.innerHTML = errorPanel(error.message); }
}

async function renderFinding(id) {
  document.body.dataset.page = "workspace";
  app.innerHTML = `<section class="page"><div class="loading">Loading evidence…</div></section>`;
  try {
    await loadData();
    const finding = state.findings.find((item) => item.id === id);
    if (!finding) {
      app.innerHTML = `<section class="page narrow"><div class="empty-state"><h1>Finding not found.</h1><p>It may have been replaced by a newer scan.</p><a class="button secondary" href="/findings" data-link>Back to findings</a></div></section>`;
      return;
    }
    const evidence = finding.evidence || [];
    app.innerHTML = `<section class="page narrow detail-page">
      <a class="back-link" href="/findings" data-link>Back to findings</a>
      <div class="detail-heading"><span class="severity ${escapeHtml(finding.severity)}">${escapeHtml(finding.severity)}</span><span>${escapeHtml(label(finding.type))}</span></div>
      <h1>${escapeHtml(finding.title)}</h1>
      <p class="lead">${escapeHtml(finding.explanation)}</p>
      <dl class="detail-meta"><div><dt>Method</dt><dd>${escapeHtml(label(finding.method))}</dd></div><div><dt>Confidence</dt><dd>${Math.round(Number(finding.confidence) * 100)}%</dd></div><div><dt>Created</dt><dd>${formatDate(finding.created_at)}</dd></div></dl>
      <section class="evidence-section"><span class="eyebrow">Source evidence</span><h2>What the scanner observed</h2>
        ${evidence.map((item) => `<article class="evidence-card"><blockquote>${escapeHtml(item.quoted_text)}</blockquote><a href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">Open official source</a></article>`).join("") || '<p>No evidence excerpt was stored.</p>'}
      </section>
      <section class="decision-box"><div><span class="eyebrow">Human decision</span><h2>Review this finding</h2><p>Scanner output is never a final claim about Metropolia guidance.</p></div>
        <div class="decision-actions"><button class="button secondary" data-status="dismissed">Dismiss</button><button class="button primary" data-status="confirmed">Confirm issue</button></div>
      </section>
    </section>`;
  } catch (error) { app.innerHTML = errorPanel(error.message); }
}

async function renderSources() {
  document.body.dataset.page = "workspace";
  app.innerHTML = `<section class="page"><div class="loading">Loading sources…</div></section>`;
  try {
    await loadData();
    app.innerHTML = `<section class="page">
      ${workspaceHeader("Sources", "The exact public Metropolia pages included in every scan.")}
      <div class="source-count">Showing <strong id="visible-source-count">${state.sources.length}</strong> of ${state.sourceTotal} registered pages</div>
      <div class="source-list">${sourceRows(state.sources)}</div>
      ${state.sources.length < state.sourceTotal ? '<div class="load-more"><button class="button secondary" data-load-sources>Load more sources</button></div>' : ""}
    </section>`;
  } catch (error) { app.innerHTML = errorPanel(error.message); }
}

function sourceRows(sources) {
  return sources.map((source) => `<article class="source-row">
    <div><span class="source-topic">${escapeHtml(label(source.topic))} · ${escapeHtml(String(source.language).toUpperCase())}</span><h2>${escapeHtml(source.title)}</h2><a href="${escapeHtml(source.url)}" target="_blank" rel="noreferrer">${escapeHtml(new URL(source.url).hostname)}</a></div>
    <div class="source-health"><strong>${source.last_http_status ? `HTTP ${Number(source.last_http_status)}` : "Awaiting scan"}</strong><small>${formatDate(source.last_checked_at)}</small></div>
  </article>`).join("");
}

async function renderHistory() {
  document.body.dataset.page = "workspace";
  app.innerHTML = `<section class="page"><div class="loading">Loading history…</div></section>`;
  try {
    await loadData();
    app.innerHTML = `<section class="page">
      ${workspaceHeader("Scan history", "Each manual and scheduled scan is recorded here.")}
      ${state.scans.length ? `<div class="history-list">${state.scans.map((scan) => `<article class="history-row">
        <span class="scan-dot ${escapeHtml(scan.status)}"></span><div><strong>${escapeHtml(label(scan.status))}</strong><small>${formatDate(scan.started_at)} · ${escapeHtml(label(scan.trigger_type))}</small>${scan.error_message ? `<p>${escapeHtml(scan.error_message)}</p>` : ""}</div>
        <dl><div><dt>Progress</dt><dd>${Number(scan.processed_count || scan.pages_checked)}/${Number(scan.source_count || scan.pages_checked)}</dd></div><div><dt>Changed</dt><dd>${Number(scan.pages_changed)}</dd></div><div><dt>Findings</dt><dd>${Number(scan.findings_created)}</dd></div></dl>
      </article>`).join("")}</div>` : '<div class="empty-state"><h2>No scans yet.</h2><p>Run the first live scan from this workspace.</p></div>'}
    </section>`;
  } catch (error) { app.innerHTML = errorPanel(error.message); }
}

function renderMethod() {
  document.body.dataset.page = "method";
  app.innerHTML = `<section class="page narrow method-page">
    <span class="eyebrow">How it works</span>
    <h1>A small, inspectable monitoring loop.</h1>
    <p class="lead">ClarityScan reads a registered set of public guidance pages. It keeps evidence and uncertainty visible instead of turning model output into fact.</p>
    <div class="method-steps">
      <article><span>Collect</span><h2>Fetch allowed public pages</h2><p>The scanner identifies itself, reads robots.txt and stores a text snapshot and content hash for each registered source.</p></article>
      <article><span>Check</span><h2>Run bounded tests</h2><p>Deterministic checks cover HTTP failures, same-site links, contacts and explicit current-year claims.</p></article>
      <article><span>Compare</span><h2>Use AI only where useful</h2><p>Changed Finnish and English RPL pages may be compared with Cloudflare-hosted Llama 3.3 70B. A result is stored only when both returned quotes exactly exist in the source text.</p></article>
      <article><span>Review</span><h2>Keep a person in control</h2><p>Every result is a possible issue. A reviewer confirms or dismisses it from the evidence page.</p></article>
    </div>
    <div class="method-boundary"><strong>Prototype boundary</strong><p>ClarityScan does not access authenticated systems, crawl the whole Metropolia site or make policy decisions.</p></div>
  </section>`;
}

async function runScan() {
  scanLayer.hidden = false;
  scanLayer.innerHTML = `<section class="scan-dialog" role="dialog" aria-modal="true"><div class="scan-spinner"></div><span class="eyebrow">Live check</span><h2>Scanning Metropolia…</h2><p>Fetching the registered official pages and checking their evidence.</p></section>`;
  try {
    const result = await api("/api/scan", { method: "POST", body: "{}" });
    if (["queued", "running"].includes(result.status)) {
      scanLayer.innerHTML = `<section class="scan-dialog result" role="dialog" aria-modal="true"><span class="success-mark">✓</span><span class="eyebrow">Full crawl started</span><h2>${Number(result.source_count)} pages queued.</h2><p>The sitemap scan continues safely in the background. Progress appears in the workspace.</p><button class="button primary" data-close-scan>View progress</button></section>`;
      return;
    }
    const outcome = Number(result.findings_created) > 0 ? "Review items are ready." : "No new review items.";
    scanLayer.innerHTML = `<section class="scan-dialog result" role="dialog" aria-modal="true"><span class="success-mark">✓</span><span class="eyebrow">Scan completed</span><h2>${outcome}</h2><div class="scan-result-grid"><div><strong>${Number(result.pages_checked)}</strong><span>pages checked</span></div><div><strong>${Number(result.pages_changed)}</strong><span>pages changed</span></div><div><strong>${Number(result.findings_created)}</strong><span>findings created</span></div></div><button class="button primary" data-close-scan>View workspace</button></section>`;
  } catch (error) {
    const recent = error.payload?.scan;
    scanLayer.innerHTML = `<section class="scan-dialog result error" role="dialog" aria-modal="true"><span class="eyebrow">Scan not started</span><h2>${escapeHtml(error.message)}</h2>${recent ? `<p>Most recent scan: ${formatDate(recent.started_at)}</p>` : ""}<button class="button secondary" data-close-scan>Return to workspace</button></section>`;
  }
}

async function render() {
  if (refreshTimer) { window.clearTimeout(refreshTimer); refreshTimer = null; }
  window.scrollTo(0, 0);
  const path = location.pathname.replace(/\/$/, "") || "/";
  document.querySelectorAll("nav a").forEach((link) => link.classList.toggle("active", path === link.getAttribute("href")));
  if (path === "/") return renderHome();
  if (path === "/universities/metropolia" || path === "/overview") return renderDashboard();
  if (path === "/findings") return renderFindings();
  if (path.startsWith("/findings/")) return renderFinding(decodeURIComponent(path.split("/").pop()));
  if (path === "/sources") return renderSources();
  if (path === "/history") return renderHistory();
  if (path === "/method") return renderMethod();
  app.innerHTML = `<section class="page narrow"><div class="empty-state"><h1>Page not found.</h1><a class="button secondary" href="/" data-link>Go home</a></div></section>`;
}

document.addEventListener("click", async (event) => {
  const link = event.target.closest("[data-link]");
  if (link && link.origin === location.origin) {
    event.preventDefault();
    navigate(link.pathname);
    return;
  }
  if (event.target.closest("[data-open-university]")) navigate("/universities/metropolia");
  if (event.target.closest("[data-run-scan]")) runScan();
  if (event.target.closest("[data-close-scan]")) { scanLayer.hidden = true; render(); }
  if (event.target.closest("[data-retry]")) render();
  const filter = event.target.closest("[data-filter]");
  if (filter) {
    document.querySelectorAll("[data-filter]").forEach((button) => button.classList.remove("active"));
    filter.classList.add("active");
    const selected = filter.dataset.filter;
    document.querySelector("#findings-results").innerHTML = findingsList(selected === "all" ? state.findings : state.findings.filter((finding) => finding.status === selected));
  }
  const statusButton = event.target.closest("[data-status]");
  if (statusButton) {
    const id = decodeURIComponent(location.pathname.split("/").pop());
    try {
      await api(`/api/findings/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ status: statusButton.dataset.status }) });
      showToast(`Finding ${statusButton.dataset.status === "confirmed" ? "confirmed" : "dismissed"}.`);
      navigate("/findings");
    } catch (error) { showToast(error.message); }
  }
  const loadSources = event.target.closest("[data-load-sources]");
  if (loadSources) {
    loadSources.disabled = true;
    loadSources.textContent = "Loading…";
    try {
      const payload = await api(`/api/sources?limit=100&offset=${state.sources.length}`);
      const next = payload.sources || [];
      state.sources.push(...next);
      document.querySelector(".source-list").insertAdjacentHTML("beforeend", sourceRows(next));
      document.querySelector("#visible-source-count").textContent = String(state.sources.length);
      if (state.sources.length >= state.sourceTotal || next.length === 0) loadSources.closest(".load-more").remove();
      else { loadSources.disabled = false; loadSources.textContent = "Load more sources"; }
    } catch (error) { loadSources.disabled = false; loadSources.textContent = "Try again"; showToast(error.message); }
  }
});

menuButton.addEventListener("click", () => {
  const open = document.body.classList.toggle("menu-open");
  menuButton.setAttribute("aria-expanded", String(open));
});
window.addEventListener("popstate", render);
render();
