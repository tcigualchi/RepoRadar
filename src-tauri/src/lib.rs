use reqwest::blocking::Client;
use serde::Serialize;
use std::{io::{BufRead, BufReader}, net::TcpListener, path::PathBuf, process::{Command, Stdio}, sync::Mutex, thread, time::Duration};
use sysinfo::{Disks, System};
use tauri::{Emitter, Manager, State};
use tauri_plugin_shell::{process::{CommandChild, CommandEvent}, ShellExt};

#[derive(Default)]
struct Backend(Mutex<Option<(CommandChild, String)>>);

impl Drop for Backend {
    fn drop(&mut self) {
        if let Ok(slot) = self.0.get_mut() {
            if let Some((child, _)) = slot.take() { let _ = child.kill(); }
        }
    }
}

#[derive(Serialize)]
struct SystemReport {
    os: String, arch: String, memory_gb: u64, cpu_threads: usize,
    free_disk_gb: u64, ollama_available: bool, ollama_version: Option<String>, gpu: Option<String>,
}

#[derive(Serialize)]
struct UpdateInfo { current: String, latest: String, available: bool, url: String }

fn ollama() -> Client { Client::builder().timeout(Duration::from_secs(10)).build().unwrap() }
fn ollama_stream() -> Client { Client::builder().timeout(Duration::from_secs(24 * 60 * 60)).build().unwrap() }

fn ollama_executable() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    #[cfg(target_os = "windows")]
    if let Some(local) = std::env::var_os("LOCALAPPDATA") { candidates.push(PathBuf::from(local).join("Programs/Ollama/ollama.exe")); }
    #[cfg(target_os = "macos")]
    {
        candidates.push(PathBuf::from("/Applications/Ollama.app/Contents/Resources/ollama"));
        if let Some(home) = std::env::var_os("HOME") { candidates.push(PathBuf::from(home).join("Applications/Ollama.app/Contents/Resources/ollama")); }
    }
    for dir in std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()) {
        candidates.push(dir.join(if cfg!(windows) { "ollama.exe" } else { "ollama" }));
    }
    candidates.into_iter().find(|path| path.is_file())
}

#[tauri::command]
fn start_backend(app: tauri::AppHandle, backend: State<'_, Backend>) -> Result<String, String> {
    let mut child = backend.0.lock().map_err(|e| e.to_string())?;
    if let Some((_, url)) = child.as_ref() { return Ok(url.clone()); }
    {
        let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        drop(listener);
        let log_dir = app.path().app_log_dir().map_err(|e| e.to_string())?;
        std::fs::create_dir_all(&log_dir).map_err(|e| e.to_string())?;
        let (mut events, process) = app.shell().sidecar("reporadar-backend")
            .map_err(|e| format!("Backend Python empacotado não encontrado: {e}"))?
            .env("REPORADAR_PORT", port.to_string()).env("REPORADAR_LOG_DIR", log_dir.to_string_lossy().to_string()).spawn().map_err(|e| e.to_string())?;
        let console_log = log_dir.join("backend-console.log");
        tauri::async_runtime::spawn(async move {
            while let Some(event) = events.recv().await {
                let bytes = match event {
                    CommandEvent::Stdout(bytes) | CommandEvent::Stderr(bytes) => bytes,
                    CommandEvent::Terminated(_) => break,
                    _ => continue,
                };
                if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(&console_log) {
                    use std::io::Write;
                    let _ = file.write_all(&bytes);
                }
            }
        });
        let url = format!("http://127.0.0.1:{port}");
        *child = Some((process, url.clone()));
        let client = ollama();
        for _ in 0..40 {
            if client.get(format!("{url}/api/health")).send().is_ok() { return Ok(url); }
            thread::sleep(Duration::from_millis(250));
        }
        return Err("O serviço local do RepoRadar não iniciou. Consulte os logs.".into());
    }
}

#[tauri::command]
fn system_report() -> SystemReport {
    let mut sys = System::new(); sys.refresh_memory(); sys.refresh_cpu_all();
    let disks = Disks::new_with_refreshed_list();
    let free_disk_gb = disks.list().iter().map(|d| d.available_space()).max().unwrap_or(0) / 1_073_741_824;
    let status = ollama().get("http://127.0.0.1:11434/api/version").send();
    let (ollama_available, ollama_version) = match status {
        Ok(r) if r.status().is_success() => (true, r.json::<serde_json::Value>().ok().and_then(|v| v["version"].as_str().map(str::to_owned))),
        _ => (false, None),
    };
    let gpu = Command::new("nvidia-smi").args(["--query-gpu=name,memory.total", "--format=csv,noheader"]).output().ok().filter(|o| o.status.success()).map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned()).filter(|s| !s.is_empty());
    SystemReport { os: std::env::consts::OS.into(), arch: std::env::consts::ARCH.into(), memory_gb: sys.total_memory() / 1_073_741_824, cpu_threads: sys.cpus().len(), free_disk_gb, ollama_available, ollama_version, gpu }
}

#[tauri::command]
fn list_models() -> Result<serde_json::Value, String> {
    ollama().get("http://127.0.0.1:11434/api/tags").send().and_then(|r| r.error_for_status()).and_then(|r| r.json()).map_err(|e| format!("Não foi possível consultar Ollama: {e}"))
}

#[tauri::command]
fn install_ollama() -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        let dir = std::env::temp_dir().join("RepoRadar-OllamaSetup.exe");
        let mut response = reqwest::blocking::get("https://ollama.com/download/OllamaSetup.exe").map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?;
        let mut file = std::fs::File::create(&dir).map_err(|e| e.to_string())?;
        std::io::copy(&mut response, &mut file).map_err(|e| e.to_string())?;
        let check = Command::new("powershell").args(["-NoProfile", "-NonInteractive", "-Command", "(Get-AuthenticodeSignature -LiteralPath $args[0]).Status -eq 'Valid'"]).arg(&dir).output().map_err(|e| e.to_string())?;
        if !check.status.success() || !String::from_utf8_lossy(&check.stdout).contains("True") { let _ = std::fs::remove_file(&dir); return Err("A assinatura digital do instalador Ollama não foi validada; instalação cancelada.".into()); }
        Command::new(&dir).spawn().map_err(|e| e.to_string())?;
        return Ok("Instalador oficial aberto. Conclua a instalação do Ollama e volte ao RepoRadar.".into());
    }
    #[cfg(target_os = "macos")]
    { Command::new("open").arg("https://ollama.com/download/mac").spawn().map_err(|e| e.to_string())?; return Ok("Página oficial do Ollama aberta. Instale o app e depois volte ao RepoRadar.".into()); }
    #[cfg(target_os = "linux")]
    { Command::new("xdg-open").arg("https://ollama.com/download/linux").spawn().map_err(|e| e.to_string())?; return Ok("Página oficial do Ollama aberta. O instalador Linux oficial requer privilégios e executa um script remoto; por segurança, conclua a instalação na página e volte ao RepoRadar.".into()); }
}

#[tauri::command]
fn start_ollama() -> Result<(), String> {
    if ollama().get("http://127.0.0.1:11434/api/version").send().is_ok() { return Ok(()); }
    let executable = ollama_executable().ok_or("Ollama nao encontrado. Instale-o e tente novamente.")?;
    let mut command = Command::new(executable);
    command.arg("serve").stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let mut process = command.spawn().map_err(|e| format!("Nao foi possivel iniciar o servico Ollama: {e}"))?;
    for _ in 0..60 {
        if ollama().get("http://127.0.0.1:11434/api/version").send().is_ok() { return Ok(()); }
        if let Some(status) = process.try_wait().map_err(|e| e.to_string())? { return Err(format!("O processo Ollama encerrou com status {status}.")); }
        thread::sleep(Duration::from_millis(500));
    }
    Err("O servico Ollama nao respondeu em 30 segundos.".into())
}

#[tauri::command]
fn pull_model(app: tauri::AppHandle, name: String) -> Result<(), String> {
    if name.len() > 100 || name.trim().is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || ":._/-".contains(c)) { return Err("Nome de modelo inválido.".into()); }
    thread::spawn(move || {
        let result = (|| -> Result<(), String> {
            let response = ollama_stream().post("http://127.0.0.1:11434/api/pull").json(&serde_json::json!({"name":name,"stream":true})).send().map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?;
            for line in BufReader::new(response).lines() {
                let line = line.map_err(|e| e.to_string())?;
                if let Ok(value) = serde_json::from_str::<serde_json::Value>(&line) { let _ = app.emit("model-pull-progress", value); }
            }
            Ok(())
        })();
        if let Err(error) = result { let _ = app.emit("model-pull-error", error); }
        else { let _ = app.emit("model-pull-complete", name); }
    });
    Ok(())
}

#[tauri::command]
fn delete_model(name: String, confirmed: bool) -> Result<(), String> {
    if !confirmed { return Err("Confirme a remoção do modelo.".into()); }
    ollama().delete("http://127.0.0.1:11434/api/delete").json(&serde_json::json!({"name":name})).send().and_then(|r| r.error_for_status()).map(|_| ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn show_model(name: String) -> Result<serde_json::Value, String> {
    ollama().post("http://127.0.0.1:11434/api/show").json(&serde_json::json!({"name":name})).send().and_then(|r| r.error_for_status()).and_then(|r| r.json()).map_err(|e| e.to_string())
}

#[tauri::command]
fn check_update() -> Result<UpdateInfo, String> {
    let repository = option_env!("REPORADAR_GITHUB_REPOSITORY").unwrap_or("");
    let parts: Vec<_> = repository.split('/').collect();
    if parts.len() != 2 || parts.iter().any(|part| part.is_empty() || !part.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))) { return Err("O repositório público de releases ainda não foi configurado para este build.".into()); }
    let release = ollama().get(format!("https://api.github.com/repos/{repository}/releases/latest"))
        .header("User-Agent", "RepoRadar-Desktop")
        .send().and_then(|r| r.error_for_status()).and_then(|r| r.json::<serde_json::Value>()).map_err(|e| format!("Falha ao consultar releases: {e}"))?;
    let latest = release["tag_name"].as_str().ok_or("Release sem tag")?.to_owned();
    let current_version = semver::Version::parse(env!("CARGO_PKG_VERSION")).map_err(|e| e.to_string())?;
    let latest_version = semver::Version::parse(latest.trim_start_matches('v')).map_err(|e| format!("Tag da release inválida: {e}"))?;
    let url = release["html_url"].as_str().filter(|u| u.starts_with("https://github.com/")).unwrap_or("https://github.com/").to_owned();
    Ok(UpdateInfo { current: current_version.to_string(), latest, available: latest_version > current_version, url })
}

pub fn run() {
    tauri::Builder::default().plugin(tauri_plugin_shell::init()).manage(Backend::default())
        .invoke_handler(tauri::generate_handler![start_backend, start_ollama, system_report, list_models, install_ollama, pull_model, delete_model, show_model, check_update])
        .run(tauri::generate_context!()).expect("error while running RepoRadar");
}
