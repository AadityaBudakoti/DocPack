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

## Release builds in GitHub Actions

Pushing a tag such as `v1.2.3` runs [`.github/workflows/release.yml`](../.github/workflows/release.yml) on GitHub-hosted Windows runners. The tag must match `docpack/__init__.py`. The workflow:

1. runs the tests and builds the Complete and Standard stages
2. signs `DocPack.exe` through SignPath (artifact configuration `launcher`), copies it into both stages and runs the self-test again
3. makes the portable ZIPs, builds the installer and runs the smoke test
4. signs the installer (artifact configuration `installer`), writes `SHA256SUMS.txt` and creates a **draft** release

Signing runs only when the `SIGNPATH_API_TOKEN` secret exists, never for pull requests. Without it, the same build produces unsigned files. Pull requests that touch packaging run an unsigned build too, so packaging breakage shows up before a release. The printed user manual is still attached to the draft release by hand.

### SignPath setup

Once SignPath Foundation accepts the project:

1. In SignPath, link the predefined **GitHub.com** trusted build system to the DocPack project, and install the SignPath GitHub App on this repository.
2. Create two artifact configurations with the slugs `launcher` and `installer`, using the files in [`.signpath/artifact-configurations`](../.signpath/artifact-configurations). Both take a `version` parameter and only accept files whose product name is **DocPack** and whose product version is the release version.
3. Use a signing policy (slug `release-signing` unless you set another) that requires manual approval.
4. Create a CI user with submitter rights on that policy and add its API token to the repository as the secret `SIGNPATH_API_TOKEN`.
5. Add the repository variable `SIGNPATH_ORGANIZATION_ID`. Set `SIGNPATH_PROJECT_SLUG` and `SIGNPATH_SIGNING_POLICY_SLUG` only if they differ from `DocPack` and `release-signing`.

Each release then sends two signing requests. Approve each one in SignPath within an hour, or the workflow times out and you rerun it.

## Signing on your own computer

Unsigned builds trigger a Windows SmartScreen warning ("Windows protected your PC") until enough people have run them. Both steps below are optional. Without them the build is unchanged.

With a code signing certificate in the Windows certificate store, pass its SHA-1 thumbprint. `package_windows.py` then signs and verifies `DocPack.exe` before the self-test:

```powershell
python scripts/package_windows.py ... --sign-thumbprint <thumbprint>
ISCC.exe /DSign "/Sdocpack=signtool.exe sign /fd sha256 /sha1 <thumbprint> /tr http://timestamp.digicert.com /td sha256 `$f" packaging/docpack.iss
```

`/DSign` makes Inno Setup sign the installer and the uninstaller with the `docpack` tool defined by `/S`. Never sign the smoke build.

Ways to get a certificate:

- **SignPath Foundation** is set up in GitHub Actions above. It doesn't work with local builds or `--sign-thumbprint`. See https://signpath.org/terms.
- **A certificate bought from a certificate authority** in your own name works with the commands above. Individual certificates now come on a hardware token or a cloud HSM, so check that the token's tools expose the certificate to `signtool`.
- **Microsoft Artifact Signing** (formerly Trusted Signing) only accepts individual developers in the USA and Canada.
