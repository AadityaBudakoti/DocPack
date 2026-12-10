"""Windows dialogs and Explorer integration (no-ops elsewhere)."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path


def _ps(script: str, timeout: int = 900) -> str:
    if os.name != "nt":
        return ""
    try:
        res = subprocess.run(
            ["powershell.exe", "-NoProfile", "-NonInteractive", "-STA", "-ExecutionPolicy", "Bypass", "-Command",
             "[Console]::OutputEncoding=[Text.Encoding]::UTF8;" + script],
            capture_output=True, text=True, encoding="utf-8", timeout=timeout,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return (res.stdout or "").strip()


def _q(s: str) -> str:
    return (s or "").replace("'", "''")


def pick_files(initial: str | None = None) -> list[str]:
    """The standard Windows Open dialog, several files at once."""
    out = _ps(
        "Add-Type -AssemblyName System.Windows.Forms;"
        "$o = New-Object System.Windows.Forms.Form -Property @{TopMost=$true; ShowInTaskbar=$false};"
        "$d = New-Object System.Windows.Forms.OpenFileDialog;"
        "$d.Title = 'Add files to DocPack'; $d.Multiselect = $true;"
        "$d.Filter = 'PDFs and images|*.pdf;*.jpg;*.jpeg;*.png;*.tif;*.tiff;*.webp;*.heic;*.heif;*.bmp;*.gif|All files|*.*';"
        f"if ('{_q(initial or '')}') {{ $d.InitialDirectory = '{_q(initial or '')}' }};"
        "if ($d.ShowDialog($o) -eq 'OK') { $d.FileNames | ForEach-Object { Write-Output $_ } }"
    )
    return [line for line in out.splitlines() if line.strip()]


def pick_folder(initial: str | None = None) -> str | None:
    out = _ps(
        "Add-Type -AssemblyName System.Windows.Forms;"
        "$o = New-Object System.Windows.Forms.Form -Property @{TopMost=$true; ShowInTaskbar=$false};"
        "$d = New-Object System.Windows.Forms.FolderBrowserDialog;"
        "$d.Description = 'Where should DocPack save the new PDF?';"
        f"if ('{_q(initial or '')}') {{ $d.SelectedPath = '{_q(initial or '')}' }};"
        "if ($d.ShowDialog($o) -eq 'OK') { Write-Output $d.SelectedPath }"
    )
    return out or None


def reveal(path: str) -> bool:
    """Open File Explorer with the file selected."""
    p = Path(path)
    if os.name != "nt" or not p.exists():
        return False
    try:
        subprocess.Popen(["explorer.exe", f"/select,{p}"], creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return True
    except OSError:
        return False


def downloads_folder() -> str:
    if os.name == "nt":
        try:
            import ctypes
            import uuid

            class GUID(ctypes.Structure):
                _fields_ = [("a", ctypes.c_ulong), ("b", ctypes.c_ushort), ("c", ctypes.c_ushort), ("d", ctypes.c_ubyte * 8)]

            u = uuid.UUID("{374DE290-123F-4565-9164-39C4925E467B}")
            g = GUID(u.fields[0], u.fields[1], u.fields[2], (ctypes.c_ubyte * 8)(*u.bytes[8:]))
            buf = ctypes.c_wchar_p()
            if ctypes.windll.shell32.SHGetKnownFolderPath(ctypes.byref(g), 0, None, ctypes.byref(buf)) == 0:
                path = buf.value
                ctypes.windll.ole32.CoTaskMemFree(buf)
                if path:
                    return path
        except Exception:
            pass
    return str(Path.home() / "Downloads")
