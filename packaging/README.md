# Windows release build

Build from the repository root with the build virtual environment active. Use Windows x64, .NET Framework 4, Inno Setup 6.4.3, Node and matching x64 Python and embeddable Python versions. Use a clean staging directory for every release.

```powershell
python -m pip install -r requirements.txt
npm.cmd ci --prefix ui
npm.cmd run build --prefix ui
npm.cmd ci --prefix docpack/office
python -m unittest discover -s tests -t .
python scripts/package_windows.py --embedded build/runtime --stage dist --output dist --node (Get-Command node.exe).Source --node-license build/node-LICENSE.txt
ISCC.exe packaging/docpack.iss
ISCC.exe /DSmokeTest /FDocPack-Smoke packaging/docpack.iss
./packaging/smoke.ps1 -SmokeInstaller (Resolve-Path dist/DocPack-Smoke.exe).Path
```

The smoke build redirects the shortcut into the test folder and excludes Windows registration. Never distribute the smoke build. Check Start menu, Desktop, Explorer integration and uninstall in a clean Windows VM with the production installer before public distribution. Verify publisher signing status and generate SHA-256 checksums after signing. Print ui/public/manual.html to A4 with CSS page size, backgrounds enabled and browser headers disabled.
