# Security Policy

## Supported versions

- **VS Code extension and Unity package**: the latest release.
- **Web version**: the live site, https://uslearn.clerindev.com, and the `production` branch it is built from.

Fixes go into the next release or deploy; older releases are not patched.

## Reporting a vulnerability

**Please do not open a public issue, discussion or pull request for a security problem.**

Report it privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/security/advisories/new)). Include:

- what an attacker can do, and against whom (a user of the extension, a visitor, the site, the maintainer);
- the steps or a URL that reproduce it;
- the versions of the extension, VS Code and Unity, or of the browser, if they matter.

The maintainer aims to answer within a week. Once a fix is released or deployed, the advisory is published with credit to you unless you ask otherwise.

## Scope

In scope:

- the VS Code extension and its language server (for example, a project or a shader file that makes them run code, or write or read files it should not);
- the Unity package (`unity-bridge/`) and the files it leaves in a project;
- the site's pages and the IDE running in the browser (for example, script injection through a shared link, an embed, a workspace ZIP or the help pages);
- the Cloudflare Pages Function behind the visit counter (`functions/`);
- how workspace files are stored in the browser.

Out of scope:

- the Unity shader sources under `Packages/` (report those to Unity);
- reports from automated scanners without a working example;
- missing security headers or best-practice advice without a concrete impact;
- denial of service by sending large amounts of traffic.
