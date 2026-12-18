import { applyLanguage, aiLanguage, getLanguage, t } from "./i18n.js";

window.REPORADAR_API = "";
export const apiFetch = (path, options) =>
  fetch(`${window.REPORADAR_API}${path}`, options);
export const $ = (selector) => document.querySelector(selector);
let ollamaReady = false;
let lastAnalysis = null;

export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );

export async function checkHealth() {
  try {
    const response = await apiFetch("/api/health");
    const data = await response.json();
    ollamaReady = data.ollama;
    $("#ollama-dot").className = `dot ${data.ollama ? "on" : "off"}`;
    $("#ollama-status").textContent = data.ollama
      ? t("connected")
      : t("installOllama");
    const models = data.models || [];
    if (models.length) {
      const selector = $("#model");
      const current = selector.value || localStorage.getItem("reporadar-model");
      selector.innerHTML = models
        .map((model) => `<option value="${esc(model)}">${esc(model)}</option>`)
        .join("");
      selector.value = models.includes(current)
        ? current
        : models.find((model) => model.startsWith(data.default_model)) ||
          models[0];
      $("#model-wrap").style.display = "flex";
      selector.onchange = () =>
        localStorage.setItem("reporadar-model", selector.value);
    } else {
      $("#model-wrap").style.display = "none";
    }
  } catch {
    ollamaReady = false;
    $("#ollama-dot").className = "dot off";
    $("#ollama-status").textContent = t("serverMissing");
  }
  return ollamaReady;
}

function markdown(source) {
  let text = esc(source);
  text = text
    .replace(/^### (.*)$/gm, "<h2>$1</h2>")
    .replace(/^## (.*)$/gm, "<h2>$1</h2>")
    .replace(/^# (.*)$/gm, "<h2>$1</h2>");
  text = text
    .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
  text = text.replace(
    /(?:^|\n)([-*] .+(?:\n[-*] .+)*)/g,
    (_match, list) =>
      `<ul>${list
        .trim()
        .split("\n")
        .map((line) => `<li>${line.replace(/^[-*] /, "")}</li>`)
        .join("")}</ul>`,
  );
  return text
    .split(/\n{2,}/)
    .map((part) =>
      /^<(h2|ul)/.test(part) ? part : `<p>${part.replace(/\n/g, "<br>")}</p>`,
    )
    .join("");
}

const formatDate = (value) =>
  value
    ? new Intl.DateTimeFormat(getLanguage(), {
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(new Date(value))
    : "—";
const formatNumber = (value) =>
  new Intl.NumberFormat(getLanguage()).format(Number(value) || 0);

export function render(data) {
  lastAnalysis = data;
  const repo = data.repository;
  const languages = Object.entries(repo.languages_bytes || {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const maxLanguageBytes = languages[0]?.[1] || 1;
  $("#results").innerHTML = `
    <div class="result-head"><div><div class="kicker">${t("report")}</div><h2 class="repo-title"><a href="${esc(repo.url)}" target="_blank" rel="noreferrer">${esc(repo.name)} ↗</a></h2><p class="repo-desc">${esc(repo.description || t("noDescription"))}</p></div><div class="updated">${t("lastPush")}<br><strong>${formatDate(repo.pushed_at)}</strong></div></div>
    <div class="metrics">
      <div class="metric"><div class="metric-label">${t("stars")}</div><div class="metric-val">${formatNumber(repo.stars)}</div><div class="metric-sub">${t("communityInterest")}</div></div>
      <div class="metric"><div class="metric-label">${t("forks")}</div><div class="metric-val">${formatNumber(repo.forks)}</div><div class="metric-sub">${t("contributions")}</div></div>
      <div class="metric"><div class="metric-label">${t("openIssues")}</div><div class="metric-val">${formatNumber(repo.open_issues)}</div><div class="metric-sub">${t("issuesPR")}</div></div>
      <div class="metric"><div class="metric-label">${t("license")}</div><div class="metric-val" style="font-size:15px">${esc(repo.license)}</div><div class="metric-sub">${t("declaredLicense")}</div></div>
      <div class="metric"><div class="metric-label">${t("created")}</div><div class="metric-val" style="font-size:15px">${formatDate(repo.created_at)}</div><div class="metric-sub">${t("age")}</div></div>
    </div>
    <div class="result-grid"><article class="analysis"><h2>${t("assessment")} <span style="font:9px var(--mono);color:var(--muted)">· ${esc(data.model)}</span></h2>${data.assessment ? `<div class="prose">${markdown(data.assessment)}</div>` : `<p class="warning">${esc(data.ai_error || t("noAssessment"))}</p>`}</article>
    <aside class="side">
      <div class="side-card"><h3>${t("languages")}</h3>${languages.length ? languages.map(([name, bytes]) => `<div class="lang"><span>${esc(name)}</span><span>${Math.round((bytes / maxLanguageBytes) * 100)}%</span></div>`).join("") : `<span class="warning">${t("noLanguage")}</span>`}</div>
      <div class="side-card"><h3>${t("topics")}</h3><div class="tags">${repo.topics?.length ? repo.topics.map((topic) => `<span class="tag">${esc(topic)}</span>`).join("") : `<span class="warning">${t("noTopics")}</span>`}</div></div>
      <div class="side-card"><h3>${t("commits")}</h3>${
        repo.recent_commits?.length
          ? repo.recent_commits
              .slice(0, 4)
              .map(
                (commit) =>
                  `<div class="lang"><span style="max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(commit.message || "Commit")}</span><span>${formatDate(commit.date)}</span></div>`,
              )
              .join("")
          : `<span class="warning">${t("noCommits")}</span>`
      }</div>
      <div class="side-card"><p class="warning">${t("metadataNote")}</p></div>
    </aside></div>`;
  $("#results").style.display = "block";
}

$("#form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("#error").style.display = "none";
  $("#results").style.display = "none";
  $("#loading").style.display = "block";
  $("#submit").disabled = true;
  $("#loading-text").textContent = t("scanSignals");
  try {
    const response = await apiFetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: $("#repo-url").value,
        model: $("#model").value || "gpt-oss:20b",
        language: aiLanguage(),
        compare_public: $("#compare-public").checked,
      }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || t("analysisFailed"));
    $("#loading").style.display = "none";
    render(data);
  } catch (error) {
    $("#loading").style.display = "none";
    $("#error").textContent = error.message;
    $("#error").style.display = "block";
  } finally {
    $("#submit").disabled = false;
  }
});

window.addEventListener("reporadar-language-change", () => {
  applyLanguage();
  if (lastAnalysis) render(lastAnalysis);
  checkHealth();
});
document.addEventListener("DOMContentLoaded", () => {
  applyLanguage();
  $("#model")?.addEventListener("change", (event) =>
    localStorage.setItem("reporadar-model", event.target.value),
  );
  checkHealth();
});
