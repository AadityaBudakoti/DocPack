# Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

This policy covers the Windows release files of DocPack published on this repository's [Releases](https://github.com/AadityaBudakoti/DocPack/releases) page. Releases are signed once the SignPath Foundation application is approved. Until then, the release notes say that the files are not signed.

## What is signed

| File | Signed |
| --- | --- |
| `DocPack.exe`, the launcher, built from [`packaging/Launcher.cs`](packaging/Launcher.cs) | Yes |
| `DocPack-Setup-<version>.exe`, the installer, built from [`packaging/docpack.iss`](packaging/docpack.iss) | Yes |
| The portable ZIPs | They contain the signed `DocPack.exe` |

Signed files carry the product name **DocPack** and the release version. SignPath checks both before it signs.

The installer and ZIPs also contain third-party components that DocPack doesn't build: the Python embeddable runtime (signed by the Python Software Foundation), Node.js in the Complete edition (signed by the OpenJS Foundation), and the native libraries of the Python packages listed in [THIRD_PARTY.md](THIRD_PARTY.md), such as PDFium, qpdf, Tesseract and Pandoc. These are included as their maintainers publish them and are not signed with the DocPack certificate.

## How a release is built and signed

1. A version tag (`v1.2.3`) matching `docpack/__init__.py` is pushed to this repository.
2. The [release workflow](.github/workflows/release.yml) runs on GitHub-hosted runners. It runs the tests, builds both editions from this repository's source and runs the self-test.
3. `DocPack.exe` is sent to SignPath. The signed launcher goes into the ZIPs and the installer, and the installer is smoke-tested.
4. The installer is sent to SignPath.
5. Every signing request needs **manual approval** by an approver in SignPath before anything is signed.
6. The workflow writes SHA-256 checksums and creates a draft release, which the maintainer reviews before publishing.

Files built anywhere else, including on a maintainer's own computer, are never signed with this certificate.

## Team roles

| Role | Members |
| --- | --- |
| Authors (may change the source without further review) | [Aaditya Budakoti](https://github.com/AadityaBudakoti) |
| Reviewers (review every change from contributors outside the team) | [Aaditya Budakoti](https://github.com/AadityaBudakoti) |
| Approvers (approve each signing request) | [Aaditya Budakoti](https://github.com/AadityaBudakoti) |

All team members use multi-factor authentication for GitHub and SignPath.

## Privacy

DocPack doesn't transfer any information to other networked systems. Documents are processed on your computer. The interface talks only to a local server on `127.0.0.1` that DocPack starts and stops itself. There is no telemetry, update check or crash reporting. Links to official upload guidelines in **Prepare** open in your browser only when you click them.

## Changes to your system

Setup installs into a folder you choose and asks before it creates a desktop shortcut or adds **Open in DocPack** to the PDF right-click menu. It registers DocPack as an app that can open PDFs but never changes your default PDF app. Remove DocPack from Windows **Settings → Apps → Installed apps** or with **Uninstall DocPack** in the installation folder. Saved editor sessions in `%LOCALAPPDATA%\DocPack` stay until you delete them.

## Reporting a problem

Report a signed file that looks wrong, or any other security problem, through [GitHub issues](https://github.com/AadityaBudakoti/DocPack/issues). Don't post private documents.
