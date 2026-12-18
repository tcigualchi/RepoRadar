from __future__ import annotations

import json
import logging
from logging.handlers import RotatingFileHandler
import os
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import uuid4

from scanner import ScanError, scan_repository

ROOT = Path(__file__).parent
HOST = "127.0.0.1"
PORT = int(os.environ.get("REPORADAR_PORT", "8000"))
GITHUB_API = "https://api.github.com"
OLLAMA_API = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
DEFAULT_MODEL = os.environ.get("OLLAMA_MODEL", "gpt-oss:20b")
JOBS: dict[str, dict] = {}
JOBS_LOCK = threading.Lock()
ALLOWED_ORIGINS = {"tauri://localhost", "http://tauri.localhost", "https://tauri.localhost", "http://127.0.0.1:1420"}


def add_cors(handler):
    origin = handler.headers.get("Origin", "")
    if origin in ALLOWED_ORIGINS:
        handler.send_header("Access-Control-Allow-Origin", origin)
        handler.send_header("Vary", "Origin")


def configure_logging():
    log_dir = os.environ.get("REPORADAR_LOG_DIR")
    if not log_dir:
        log_dir = str(Path.home() / ".local" / "state" / "reporadar" / "logs")
    try:
        Path(log_dir).mkdir(parents=True, exist_ok=True)
        logging.basicConfig(handlers=[RotatingFileHandler(Path(log_dir) / "backend.log", maxBytes=2_000_000, backupCount=3, encoding="utf-8")], level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    except OSError:
        logging.basicConfig(level=logging.INFO)


class RequestError(Exception):
    pass


def fetch_json(url: str, *, headers: dict[str, str] | None = None, data: dict | None = None, timeout: int = 25):
    req_headers = {"Accept": "application/vnd.github+json", "User-Agent": "RepoRadar/1.0"}
    req_headers.update(headers or {})
    body = json.dumps(data).encode() if data is not None else None
    if body:
        req_headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=body, headers=req_headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:500]
        raise RequestError(f"HTTP {exc.code}: {detail}") from exc
    except (urllib.error.URLError, TimeoutError) as exc:
        raise RequestError(str(getattr(exc, "reason", exc))) from exc


def parse_repo_url(value: str) -> tuple[str, str]:
    value = value.strip()
    if not value:
        raise RequestError("Informe a URL de um repositório público do GitHub.")
    parsed = urllib.parse.urlparse(value if "://" in value else "https://" + value)
    if parsed.hostname not in {"github.com", "www.github.com"}:
        raise RequestError("Use uma URL github.com/owner/repository.")
    parts = [part for part in parsed.path.split("/") if part]
    if len(parts) < 2 or not re.fullmatch(r"[A-Za-z0-9_.-]+", parts[0]) or not re.fullmatch(r"[A-Za-z0-9_.-]+", parts[1]):
        raise RequestError("A URL precisa incluir o proprietário e o nome do repositório.")
    return parts[0], parts[1].removesuffix(".git")


def update_job(job_id: str, **updates):
    with JOBS_LOCK:
        if job_id in JOBS:
            JOBS[job_id].update(updates)


def run_job(job_id: str, owner: str, repo: str, model: str, language: str, compare_public: bool):
    try:
        result = scan_repository(owner, repo, model, language, lambda **updates: update_job(job_id, **updates), compare_public=compare_public)
        update_job(job_id, state="complete", status="Full repository review complete", phase="complete", result=result, finished_at=time.time())
    except Exception as exc:
        update_job(job_id, state="error", status=str(exc), error=str(exc), phase="error", finished_at=time.time())


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status: int, payload: dict):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        add_cors(self)
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        parsed_path = urllib.parse.urlparse(self.path).path
        if parsed_path.startswith("/api/jobs/"):
            job_id = parsed_path.rsplit("/", 1)[-1]
            with JOBS_LOCK:
                job = JOBS.get(job_id)
                result = dict(job) if job else None
            if not result:
                self.send_json(404, {"error": "Analysis job not found or expired."})
                return
            result.pop("thread", None)
            self.send_json(200, result)
            return
        if self.path == "/api/health":
            try:
                tags = fetch_json(OLLAMA_API + "/api/tags", headers={}, timeout=3)
                models = [m.get("name") for m in tags.get("models", [])]
                self.send_json(200, {"ollama": True, "models": models, "default_model": DEFAULT_MODEL})
            except RequestError:
                self.send_json(200, {"ollama": False, "models": [], "default_model": DEFAULT_MODEL})
            return
        path = "/index.html" if self.path == "/" else self.path
        file_path = (ROOT / "static" / path.lstrip("/")).resolve()
        static_root = (ROOT / "static").resolve()
        if static_root not in file_path.parents or not file_path.is_file():
            self.send_error(404)
            return
        mime = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml"}.get(file_path.suffix, "text/plain; charset=utf-8")
        raw = file_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        if self.path != "/api/analyze":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 20000:
                raise RequestError("Request too large.")
            body = json.loads(self.rfile.read(length) or b"{}")
            owner, repo = parse_repo_url(body.get("url", ""))
            model = str(body.get("model", DEFAULT_MODEL)).strip()[:100] or DEFAULT_MODEL
            language = str(body.get("language", "Portuguese")).strip()[:60] or "Portuguese"
            compare_public = body.get("compare_public", True) is not False
            job_id = uuid4().hex
            with JOBS_LOCK:
                cutoff = time.time() - 2 * 60 * 60
                for old_id in [key for key, value in JOBS.items() if value.get("state") != "running" and value.get("created_at", 0) < cutoff]:
                    JOBS.pop(old_id, None)
                JOBS[job_id] = {"state": "running", "status": "Starting full repository scan", "phase": "starting", "current": 0, "total": 0, "created_at": time.time()}
            thread = threading.Thread(target=run_job, args=(job_id, owner, repo, model, language, compare_public), daemon=True)
            thread.start()
            self.send_json(202, {"job_id": job_id})
        except (RequestError, ValueError, json.JSONDecodeError) as exc:
            self.send_json(400, {"error": str(exc)})

    def do_OPTIONS(self):
        self.send_response(204)
        add_cors(self)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def log_message(self, fmt, *args):
        logging.info("%s %s", self.client_address[0], fmt % args)


if __name__ == "__main__":
    configure_logging()
    print(f"RepoRadar is running at http://{HOST}:{PORT}")
    print(f"Ollama: {OLLAMA_API} | default model: {DEFAULT_MODEL}")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
