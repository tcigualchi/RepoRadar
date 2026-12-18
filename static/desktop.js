import { $, esc, checkHealth } from "./app.js";
import { t } from "./i18n.js";

let invoke, listen;
let previousBytes = 0,
  previousAt = Date.now();
let cachedReport = null,
  cachedModels = null;

window.bootDesktop = async () => {
  try {
    ({ invoke } = await import("@tauri-apps/api/core"));
    ({ listen } = await import("@tauri-apps/api/event"));
  } catch {
    await checkHealth();
    return;
  }
  try {
    const endpoint = await invoke("start_backend");
    window.REPORADAR_API = endpoint;
    document.body.classList.add("desktop-mode");
    $("#open-setup").addEventListener("click", () => openSetup());
    await invoke("start_ollama").catch(() => null);
    await checkHealth();
    const report = await invoke("system_report");
    const models = await invoke("list_models").catch(() => ({ models: [] }));
    cachedReport = report;
    cachedModels = models;
    await listen("model-pull-progress", (event) => {
      const payload = event.payload,
        now = Date.now(),
        bytes = Number(payload.completed) || 0;
      const rate = Math.max(
        0,
        (bytes - previousBytes) / Math.max(0.1, (now - previousAt) / 1000),
      );
      previousBytes = bytes;
      previousAt = now;
      const status = $("#setup-status");
      if (status)
        status.textContent = `${payload.status || t("startingDownload")} · ${(bytes / 1073741824).toFixed(2)}/${(Number(payload.total || 0) / 1073741824).toFixed(2)} GB · ${(rate / 1048576).toFixed(1)} MB/s`;
    });
    await listen("model-pull-complete", async (event) => {
      const status = $("#setup-status");
      if (status)
        status.textContent = `${event.payload} ${t("downloadComplete")}`;
      await checkHealth();
      [cachedReport, cachedModels] = await Promise.all([
        invoke("system_report"),
        invoke("list_models").catch(() => ({ models: [] })),
      ]);
      await openSetup();
    });
    await listen("model-pull-error", (event) => {
      const status = $("#setup-status");
      if (status)
        status.textContent = `${t("downloadErrorPrefix")}${event.payload}`;
    });
    if (!report.ollama_available || !(models.models || []).length)
      await openSetup(report, models);
  } catch (error) {
    console.error("RepoRadar desktop startup failed", error);
    $("#ollama-status").textContent = t("serverMissing");
  }
};

async function openSetup(report, models) {
  cachedReport = report || cachedReport;
  cachedModels = models || cachedModels;
  let panel = $("#setup-panel");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "setup-panel";
    panel.className = "setup-panel";
    document.querySelector(".wrap").prepend(panel);
  }
  panel.style.display = "block";
  if (!cachedReport || !cachedModels) {
    panel.innerHTML = `<div class="setup-head"><strong>${t("setupTitle")}</strong><button id="close-setup">${t("close")}</button></div><p>${t("checkingAI")}</p>`;
    $("#close-setup").onclick = () => {
      panel.style.display = "none";
    };
    try {
      [cachedReport, cachedModels] = await Promise.all([
        invoke("system_report"),
        invoke("list_models").catch(() => ({ models: [] })),
      ]);
    } catch (error) {
      panel.querySelector("p").textContent = String(error);
      return;
    }
  }
  report = cachedReport;
  models = cachedModels;
  const installed =
    (models.models || [])
      .map(
        (model) =>
          `<li><code>${esc(model.name)}</code> · ${(model.size / 1073741824).toFixed(1)} GB <button data-info="${esc(model.name)}">${t("details")}</button><button data-delete="${esc(model.name)}">${t("remove")}</button></li>`,
      )
      .join("") || `<li>${t("noneInstalled")}</li>`;
  const gpu = report.gpu || t("notDetected");
  panel.innerHTML = `<div class="setup-head"><strong>${t("setupTitle")}</strong><button id="close-setup">${t("close")}</button></div><p>${t("system")}: ${esc(report.os)} · ${esc(report.arch)} · ${report.memory_gb} GB ${t("ram")} · ${report.free_disk_gb} GB ${t("free")} · ${report.cpu_threads} ${t("threads")} · ${t("gpu")}: ${esc(gpu)}</p><p>${t("ollama")}: ${report.ollama_available ? `v${esc(report.ollama_version || "")}` : t("notInstalled")}</p><div id="setup-status" role="status"></div><div class="setup-actions">${report.ollama_available ? "" : `<button id="install-ollama">${t("installOllamaButton")}</button>`}<label for="model-choice">${t("chooseModel")}</label><input id="model-choice" type="text" placeholder="qwen3.5:9b" maxlength="100" autocomplete="off"><button id="pull-model" class="primary">${t("downloadModel")}</button></div><strong>${t("installedModels")}</strong><ul>${installed}</ul><small>${t("downloadsConsent")}</small></section>`;
  $("#close-setup").onclick = () => {
    panel.style.display = "none";
  };
  $("#install-ollama")?.addEventListener("click", async () => {
    if (!confirm(t("installConsent"))) return;
    $("#setup-status").textContent = await invoke("install_ollama").catch(
      (error) => String(error),
    );
  });
  $("#pull-model").onclick = async () => {
    const name = $("#model-choice").value.trim();
    if (!name || !/^[a-zA-Z0-9:._/-]{1,100}$/.test(name)) {
      $("#setup-status").textContent = t("invalid");
      return;
    }
    if (report.free_disk_gb < 8 && !confirm(t("lowDisk"))) return;
    if (!confirm(`${t("downloadConsent")} ${name} ${t("usingOllama")}`)) return;
    previousBytes = 0;
    previousAt = Date.now();
    $("#setup-status").textContent = t("startingDownload");
    await invoke("pull_model", { name }).catch((error) => {
      $("#setup-status").textContent = String(error);
    });
  };
  panel.querySelectorAll("[data-delete]").forEach(
    (button) =>
      (button.onclick = async () => {
        if (!confirm(`${t("confirmRemove")} ${button.dataset.delete}?`)) return;
        await invoke("delete_model", {
          name: button.dataset.delete,
          confirmed: true,
        });
        await checkHealth();
        [cachedReport, cachedModels] = await Promise.all([
          invoke("system_report"),
          invoke("list_models").catch(() => ({ models: [] })),
        ]);
        await openSetup();
      }),
  );
  panel.querySelectorAll("[data-info]").forEach(
    (button) =>
      (button.onclick = async () => {
        const result = await invoke("show_model", {
          name: button.dataset.info,
        }).catch((error) => ({ error: String(error) }));
        $("#setup-status").textContent =
          result.error ||
          `${button.dataset.info} · ${result.details?.family || "Ollama"} · ${JSON.stringify(result.details || result).slice(0, 250)}`;
      }),
  );
}

window.addEventListener("reporadar-language-change", () => {
  if ($("#setup-panel")?.style.display === "block" && invoke)
    openSetup(cachedReport, cachedModels);
});

window.bootDesktop();
