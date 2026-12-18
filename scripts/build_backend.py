"""Build the Python analysis server as a target-native Tauri sidecar."""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--target-triple", required=True)
    args = parser.parse_args()
    sep = ";" if os.name == "nt" else ":"
    subprocess.run([
        sys.executable, "-m", "PyInstaller", "--clean", "--noconfirm", "--onefile",
        "--name", "reporadar-backend", "--add-data", f"{ROOT / 'static'}{sep}static",
        str(ROOT / "app.py"),
    ], cwd=ROOT, check=True)
    out = ROOT / "src-tauri" / "binaries"
    out.mkdir(parents=True, exist_ok=True)
    suffix = ".exe" if "windows" in args.target_triple else ""
    source = ROOT / "dist" / f"reporadar-backend{suffix}"
    destination = out / f"reporadar-backend-{args.target_triple}{suffix}"
    shutil.copy2(source, destination)
    destination.chmod(destination.stat().st_mode | 0o111)
    print(f"Created {destination}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
