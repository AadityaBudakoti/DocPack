# Windows release build

The version is set once, in `docpack/__init__.py`. `package_windows.py` stamps it into `DocPack.exe`, names the ZIP after it and writes `packaging/version.iss` for the installer. Run it before `ISCC.exe`. To release, change `__version__`, rebuild the UI if the manual changed, and run the tests. `tests/test_version.py` fails if the version is typed anywhere else.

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

The smoke build redirects the shortcut into the test folder and excludes Windows registration. Never distribute the smoke build. Check Start menu, Desktop, Explorer integration and uninstall in a clean Windows VM with the production installer before public distribution. Generate SHA-256 checksums after signing. Print ui/public/manual.html to A4 with CSS page size, backgrounds enabled and browser headers disabled.

## Signing

Unsigned builds trigger a Windows SmartScreen warning ("Windows protected your PC") until enough people have run them. Both steps below are optional. Without them the build is unchanged.

With a code signing certificate in the Windows certificate store, pass its SHA-1 thumbprint. `package_windows.py` then signs and verifies `DocPack.exe` before the self-test:

```powershell
python scripts/package_windows.py ... --sign-thumbprint <thumbprint>
ISCC.exe /DSign "/Sdocpack=signtool.exe sign /fd sha256 /sha1 <thumbprint> /tr http://timestamp.digicert.com /td sha256 `$f" packaging/docpack.iss
```

`/DSign` makes Inno Setup sign the installer and the uninstaller with the `docpack` tool defined by `/S`. Never sign the smoke build.

Ways to get a certificate:

- **SignPath Foundation** issues free certificates to open-source projects with an OSI licence such as MIT. The certificate names SignPath Foundation as the publisher, every maintainer needs multi-factor authentication, and the signed files must be built by CI from this repository. That means moving this Windows build into GitHub Actions first, and signing happens in SignPath's service, not with `--sign-thumbprint`. See https://signpath.org/terms.
- **A certificate bought from a certificate authority** in your own name works with the commands above. Individual certificates now come on a hardware token or a cloud HSM, so check that the token's tools expose the certificate to `signtool`.
- **Microsoft Artifact Signing** (formerly Trusted Signing) only accepts individual developers in the USA and Canada.
