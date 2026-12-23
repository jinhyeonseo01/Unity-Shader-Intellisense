// The Unity package (unity-bridge/) that tells of the running editor. The user
// installs it: the extension does not change the project's packages.
import { env, l10n, window } from "vscode";

type Manifest = { version: string; repository: { url: string } };

/** The package that goes with this version of the extension: both are released under one tag. */
export const packageUrl = ({ version, repository }: Manifest) => `${repository.url}?path=/unity-bridge#vscode-v${version}`;

export async function connectUnity(manifest: Manifest): Promise<void> {
  const url = packageUrl(manifest);
  const copy = l10n.t("Copy URL");
  const chosen = await window.showInformationMessage(l10n.t("Install the Shader IntelliSense package in Unity"), {
    modal: true,
    detail: `${l10n.t("In Unity, open Window > Package Manager, choose + > Install package from git URL, and paste this URL. To update the package, do the same again.")}\n\n${url}`,
  }, copy);
  if (chosen === copy) await env.clipboard.writeText(url);
}
