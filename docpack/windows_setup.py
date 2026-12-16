"""Optional Windows per-user installation and PDF handler registration."""
from pathlib import Path
import os
import shutil
import sys

CLASSES = r"Software\Classes"
APP = CLASSES + r"\DocPack.PDF"
MENU = CLASSES + r"\SystemFileAssociations\.pdf\shell\DocPack"
CAP = r"Software\DocPack\Capabilities"
OPEN = CLASSES + r"\.pdf\OpenWithProgids"
REGISTER = r"Software\RegisteredApplications"


def entries(root):
    command = f'"{root / "runtime" / "python.exe"}" -B -m docpack ui --open "%1"'
    return [(APP, "", "DocPack PDF"), (APP+r"\shell\open\command", "", command),
            (MENU, "", "Open in DocPack"), (MENU+r"\command", "", command),
            (OPEN, "DocPack.PDF", ""), (CAP, "ApplicationName", "DocPack"),
            (CAP, "ApplicationDescription", "Open and edit PDF documents offline"),
            (CAP+r"\FileAssociations", ".pdf", "DocPack.PDF"), (REGISTER, "DocPack", CAP)]


def register(root, remove=False):
    import winreg as reg
    for path, name, value in entries(root):
        if remove:
            try:
                with reg.OpenKey(reg.HKEY_CURRENT_USER, path, 0, reg.KEY_READ | reg.KEY_SET_VALUE) as key:
                    if reg.QueryValueEx(key, name)[0] == value:
                        reg.DeleteValue(key, name)
            except FileNotFoundError:
                pass
        else:
            with reg.CreateKey(reg.HKEY_CURRENT_USER, path) as key:
                reg.SetValueEx(key, name, 0, reg.REG_SZ, value)
    if remove:
        for path in (APP+r"\shell\open\command", APP+r"\shell\open", APP+r"\shell", APP,
                     MENU+r"\command", MENU, CAP+r"\FileAssociations", CAP):
            try:
                with reg.OpenKey(reg.HKEY_CURRENT_USER, path) as key:
                    empty = reg.QueryInfoKey(key)[:2] == (0, 0)
                if empty:
                    reg.DeleteKey(reg.HKEY_CURRENT_USER, path)
            except FileNotFoundError:
                pass
    import ctypes
    ctypes.windll.shell32.SHChangeNotify(0x08000000, 0, None, None)


def install(source, target):
    if target.exists():
        raise ValueError("DocPack is already installed. Unregister the old version and move its folder first.")
    if target.is_relative_to(source):
        raise ValueError("Extract the portable copy outside the installation folder.")
    target.parent.mkdir(parents=True, exist_ok=True)
    bundled = {"DocPack.bat", "Install.bat", "Unregister.bat", "docpack", "runtime", "docs",
               "LICENSE", "README.md", "GUIDE.md", "THIRD_PARTY.md"}
    def skip(folder, names):
        if Path(folder) == source:
            return set(names) - bundled
        return shutil.ignore_patterns("__pycache__", "*.pyc")(folder, names)
    shutil.copytree(source, target, ignore=skip)
    if not (target/"runtime"/"python.exe").is_file():
        raise ValueError("Missing bundled runtime.")


def main():
    source = Path(__file__).resolve().parents[1]
    target = (Path(os.environ["LOCALAPPDATA"])/"Programs"/"DocPack").resolve()
    remove = "--unregister" in sys.argv
    if remove:
        if source != target:
            raise ValueError("Run Unregister from the installed folder.")
        register(target, True)
        print("Registration removed. Close DocPack and remove this folder to finish uninstalling:", target)
        return
    print("Install DocPack for this Windows account in", target)
    print("Adds an Explorer menu item and makes DocPack available in Default apps.")
    if input("Continue? [y/N] ").lower() != "y":
        return
    install(source, target)
    register(target)
    print("Installed. To use DocPack by default, choose it for .pdf in Windows Settings > Apps > Default apps.")
    print("Launch DocPack.bat or run Unregister.bat in", target)


if __name__ == "__main__":
    main()
