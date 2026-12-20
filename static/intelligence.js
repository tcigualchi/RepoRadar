import { apiFetch, $, esc, render } from "./app.js";
import { getLanguage, t } from "./i18n.js";

const progress = document.createElement("progress");
progress.className = "progress";
progress.max = 100;
progress.value = 0;
const detail = document.createElement("small");
$("#loading").append(progress, detail);
let latestResult = null;

async function waitForScan(id) {
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const response = await apiFetch(`/api/jobs/${encodeURIComponent(id)}`);
    const job = await response.json();
    if (!response.ok) throw new Error(job.error || t("analysisFailed"));
    $("#loading-text").textContent = t("scanStatus");
    if (job.total > 0)
      detail.textContent = ` · ${job.current || 0}/${job.total} ${t("files")}`;
    else detail.textContent = ` · ${t("scanLong")}`;
    progress.removeAttribute("value");
    if (job.state === "complete") return job.result;
    if (job.state === "error")
      throw new Error(job.error || t("analysisFailed"));
  }
}

function showCoverage(data) {
  const coverage = data.coverage;
  if (!coverage) return;
  const files = (coverage.files || [])
    .map(
      (file) =>
        `<li>${esc(file.path)} <span class="file-kind">· ${esc(file.kind)} · ${esc(file.status)}</span></li>`,
    )
    .join("");
  $(".metrics").insertAdjacentHTML(
    "afterend",
    `<div class="coverage"><strong>${t("coverage")}</strong> · ${coverage.total_files} ${t("catalogued")} · ${coverage.text_files} ${t("textReviewed")} / ${coverage.text_chunks} ${t("segments")} · ${coverage.images_analyzed} ${t("of")} ${coverage.image_files} ${t("images")} · ${coverage.binary_files} ${t("binaries")} (${(coverage.archive_bytes_uncompressed / 1048576).toFixed(1)} ${t("uncompressed")})<details><summary>${t("showFiles")}</summary><ul class="file-list">${files}</ul></details></div>`,
  );
}

function exportReview(data) {
  const repo = data.repository,
    map = data.codebase_map || {},
    findings = data.code_findings || [],
    suggestions = data.suggestions || [],
    matches = data.code_comparisons?.matches || [];
  const lines = [
    `# ${t("report")}: ${repo.name}`,
    "",
    `- Repository: ${repo.url}`,
    `- Model: ${data.model}`,
    `- Files: ${data.coverage?.total_files ?? map.files_counted ?? 0}`,
    "",
    `## ${t("assessment")}`,
    "",
    data.assessment || t("noAssessment"),
    "",
    `## ${t("mapTitle")}`,
    "",
    JSON.stringify(map, null, 2),
    "",
    `## ${t("suggestedDiff")}`,
    "",
    ...suggestions.flatMap((item) => [
      `### ${item.title}`,
      `${item.path}:${item.line} — ${item.reason}`,
      ...item.before.split("\n").map((line) => `- ${line}`),
      ...item.after.split("\n").map((line) => `+ ${line}`),
      "",
    ]),
    `## ${t("similarCode")}`,
    "",
    ...(matches.length
      ? matches.map(
          (item) =>
            `- [${item.repository}/${item.path}:${item.line}](${item.url}) — ${item.snippet}`,
        )
      : [data.code_comparisons?.note || t("noMatches")]),
    "",
    `## ${t("ruleLeads")}`,
    "",
    ...findings.map(
      (item) =>
        `- ${item.severity.toUpperCase()} ${item.path}:${item.line} — ${item.reason}`,
    ),
  ];
  const blob = new Blob([lines.join("\n")], {
    type: "text/markdown;charset=utf-8",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `reporadar-${(repo.name || "review").replace(/[^a-z0-9_-]+/gi, "-")}.md`;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function showCodeIntelligence(data) {
  const map = data.codebase_map || {},
    findings = data.code_findings || [],
    repo = data.repository,
    suggestions = data.suggestions || [],
    comparisons = data.code_comparisons || {},
    hits = comparisons.matches || [];
  const manifests =
    (map.key_manifests || [])
      .map(
        (item) =>
          `<span class="intel-tag">${esc(item.ecosystem)} · ${esc(item.path)}</span>`,
      )
      .join("") || `<small>${t("noManifest")}</small>`;
  const areas =
    (map.top_level_areas || [])
      .map((item) => `<span class="intel-tag">${esc(item)}/</span>`)
      .join("") || `<small>${t("noSource")}</small>`;
  const findingsHtml = findings
    .slice(0, 60)
    .map((item) => {
      const href = `${repo.url}/blob/${(repo.default_branch || "HEAD").split("/").map(encodeURIComponent).join("/")}/${item.path.split("/").map(encodeURIComponent).join("/")}#L${item.line}`;
      return `<div class="finding"><div class="finding-head"><span class="severity">${esc(item.severity)}</span><strong>${esc(item.id)}</strong><span>${esc(item.reason)}</span></div><code>${esc(item.path)}:${item.line} ${esc(item.evidence)}</code><a href="${esc(href)}" target="_blank" rel="noreferrer">${t("openEvidence")} ↗</a></div>`;
    })
    .join("");
  const suggestionsHtml =
    suggestions
      .map((item) => {
        const href = `${repo.url}/blob/${(repo.default_branch || "HEAD").split("/").map(encodeURIComponent).join("/")}/${item.path.split("/").map(encodeURIComponent).join("/")}#L${item.line}`;
        return `<article class="proposal"><div class="proposal-title"><strong>${esc(item.title)}</strong><p>${esc(item.reason)} ${item.impact ? `${t("impact")}: ${esc(item.impact)} · ` : ""}<a href="${esc(href)}" target="_blank" rel="noreferrer">${esc(item.path)}:${item.line}</a></p></div><div class="diff-file">${esc(item.path)} · ${t("suggestedDiffTag")}</div>${item.before
          .split("\n")
          .map(
            (line) => `<span class="diff-line diff-old">− ${esc(line)}</span>`,
          )
          .join("")}${item.after
          .split("\n")
          .map(
            (line) => `<span class="diff-line diff-new">+ ${esc(line)}</span>`,
          )
          .join("")}</article>`;
      })
      .join("") || `<p class="intel-note">${t("noProposal")}</p>`;
  const hitsHtml =
    hits
      .map(
        (item) =>
          `<div class="compare-hit"><strong>${esc(item.repository)}</strong> · ${esc(item.path)}:${item.line} · ${esc(item.language || "code")}<code>${esc(item.snippet)}</code><small>${t("comparedWith")} ${esc(item.local_path || t("localSource"))} · ${esc(item.query_excerpt || "")}</small><br><a href="${esc(item.url)}" target="_blank" rel="noreferrer">${t("openSource")} ↗</a></div>`,
      )
      .join("") ||
    `<p class="intel-note">${esc(comparisons.note || t("noMatches"))}</p>`;
  const section = document.createElement("section");
  section.className = "intel";
  section.innerHTML = `<div class="intel-head"><h2>${t("mapTitle")} · ${esc(comparisons.provider || "Sourcegraph")}</h2><button type="button" class="export-btn">${t("downloadReview")}</button></div><p class="intel-note">${t("intelNote")}</p><div class="intel-grid"><div class="intel-card"><strong>${map.files_counted ?? 0}</strong><small>${t("cataloguedFiles")}</small></div><div class="intel-card"><strong>${map.test_paths_count ?? 0}</strong><small>${t("testPaths")}</small></div><div class="intel-card"><strong>${(map.ci_workflow_paths || []).length}</strong><small>${t("ciFiles")}</small></div><div class="intel-card"><strong>${findings.length}</strong><small>${t("ruleMatches")}</small></div><div class="intel-card"><b>${t("stack")}</b><div class="intel-tags">${manifests}</div></div><div class="intel-card"><b>${t("areas")}</b><div class="intel-tags">${areas}</div></div><div class="intel-card"><b>${t("languageCounts")}</b><div class="intel-tags">${
    Object.entries(map.languages_by_file_count || {})
      .map(
        ([name, count]) =>
          `<span class="intel-tag">${esc(name)} · ${count}</span>`,
      )
      .join("") || "—"
  }</div></div><div class="intel-card"><b>${t("ciSignals")}</b><div class="intel-tags">${
    (map.ci_workflow_paths || [])
      .slice(0, 6)
      .map((item) => `<span class="intel-tag">${esc(item)}</span>`)
      .join("") || `<small>${t("noCI")}</small>`
  }</div></div></div><h3 class="intel-subtitle">${t("suggestedDiff")}</h3>${suggestionsHtml}<h3 class="intel-subtitle">${t("similarCode")}</h3>${hitsHtml}<h3 class="intel-subtitle">${t("ruleLeads")}</h3>${findingsHtml || `<p class="intel-note">${t("noRuleMatches")}</p>`}`;
  $("#results").append(section);
  section
    .querySelector(".export-btn")
    .addEventListener("click", () => exportReview(data));
}

function renderExtras(data) {
  showCoverage(data);
  showCodeIntelligence(data);
}

$("#form").addEventListener(
  "submit",
  async (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    $("#error").style.display = "none";
    $("#results").style.display = "none";
    $("#loading").style.display = "block";
    $("#submit").disabled = true;
    $("#loading-text").textContent = t("scanSignals");
    progress.removeAttribute("value");
    detail.textContent = "";
    try {
      const response = await apiFetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: $("#repo-url").value,
          model: $("#model").value || "gpt-oss:20b",
          language: { pt: "Portuguese", en: "English", es: "Spanish" }[
            getLanguage()
          ],
          compare_public: $("#compare-public").checked,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t("downloadError"));
      latestResult = await waitForScan(data.job_id);
      $("#loading").style.display = "none";
      render(latestResult);
      renderExtras(latestResult);
    } catch (error) {
      $("#loading").style.display = "none";
      $("#error").textContent = error.message;
      $("#error").style.display = "block";
    } finally {
      $("#submit").disabled = false;
    }
  },
  true,
);

window.addEventListener("reporadar-language-change", () => {
  if (latestResult && $("#results").style.display !== "none")
    renderExtras(latestResult);
});
