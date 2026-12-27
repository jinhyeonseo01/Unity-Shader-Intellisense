// The environment tab of the shader panel: the platform and the quality level,
// then the settings by where Unity decides them.
import { l10n } from "vscode";
import {
  briefText, type EnvironmentForm, type EnvironmentFormField, type EnvironmentFormSection, type EnvironmentValue, type QualityLevel, type ShaderContext,
} from "@clerin/shader-language-server/protocol";
import { attribute, link, optionHtml, options, switchHtml } from "./controls";
import { environmentValueText, fileName, platformSource, projectName, qualitySource, qualityText, sceneLabel } from "./labels";
import { escapeHtml as h } from "./page";

function changedText(fields: EnvironmentValue[]): string {
  const changed = fields.filter(({ previewed }) => previewed).length;
  return changed ? ` <span class="mine">${h(l10n.t("{0} changed", changed))}</span>` : "";
}

/** `title`: what the pointer shows over the name. */
function settingRow({ key, label, options: values, base, applied, previewed, saved, unknown }: EnvironmentFormField, live: boolean, title = ""): string {
  const name = label ?? sceneLabel(key);
  const id = `value-${key}`;
  const control = values ? `<select id="${id}" data-key="${key}"${attribute("disabled", !live)}>${options(values, applied)}</select>` : switchHtml(key, name, applied === true, !live, id);
  const textOf = (given: typeof base) => values?.find(([value]) => value === given)?.[1] ?? environmentValueText(given);
  const about = [
    ...(saved === undefined ? [] : [l10n.t("Not saved in Unity, the file has {0}", textOf(saved))]),
    ...(unknown === "name" ? [l10n.t("The project's URP has no setting of a name that is known")] : []),
    ...(unknown === "value" ? [l10n.t("The project has a value that is not known, {0} is used", textOf(base))] : []),
  ].map((text) => `<span class="change">${h(text)}</span>`).join("");
  const change = !previewed ? "" : `<span class="change"><span>${h(l10n.t("Originally {0}", textOf(base)))}</span>${
    live ? link("revert", l10n.t("Revert"), { key, mine: true, title: l10n.t("Revert {0}", name) }) : ""}</span>`;
  return `<div class="row${previewed ? " changed" : ""}" data-setting="${h(name)}"><label for="${id}"${previewed ? ' class="mine"' : ""}${title && ` title="${h(title)}"`}>${h(name)}</label>${control}${about}${change}</div>`;
}

/** `changed`: whether settings are previewed over those of the level. */
function levelHtml({ name, summary }: QualityLevel, { applied, base }: EnvironmentForm["quality"], changed: boolean, live: boolean): string {
  const chosen = name === applied;
  const about = !summary ? [l10n.t("without URP")] : [
    summary.renderingPath,
    !summary.shadowCascades ? l10n.t("No main light shadows")
      : summary.softShadows ? l10n.t("Shadow cascades: {0}, soft", summary.shadowCascades) : l10n.t("Shadow cascades: {0}", summary.shadowCascades),
    summary.ssao ? l10n.t("SSAO on") : l10n.t("SSAO off"),
  ];
  return optionHtml("quality", name, `${h(name)}${chosen && changed ? ` <span class="mine">${h(l10n.t("changed"))}</span>` : ""}`, [h(about.join(" · "))],
    { chosen, live, end: name === base ? `<small>${h(l10n.t("the project's"))}</small>` : "" });
}

/** The Volume Profile that is taken as the scene's. A project can have many, so a list of its own asks for one. */
function profileRow({ applied, previewed, key }: EnvironmentValue, live: boolean): string {
  const name = l10n.t("Volume Profile of the scene");
  const shown = typeof applied === "string" ? fileName(applied).replace(/\.asset$/i, "") : l10n.t("None");
  const title = typeof applied === "string" ? applied : l10n.t("Choose a Volume Profile of the project");
  const change = previewed && live ? `<span class="change">${link("revert", l10n.t("Revert"), { key, mine: true, title: l10n.t("Revert {0}", name) })}</span>` : "";
  return `<div class="row${previewed ? " changed" : ""}" data-setting="${h(name)}"><span${previewed ? ' class="mine"' : ""}>${h(name)}</span>${
    live ? link("pickVolumeProfile", shown, { title }) : `<span>${h(shown)}</span>`}${change}</div>`;
}

/** The section of the volumes also has the profile that decides them. */
type Place = EnvironmentFormSection & { profile: EnvironmentValue | null };
const valuesOf = ({ fields, profile }: Place): EnvironmentValue[] => [...(profile ? [profile] : []), ...fields];

function placeHtml(place: Place, live: boolean): string {
  const { id, title, fields, brief, file, profile } = place;
  return `<details class="place" data-key="section:${id}"><summary>${h(title ?? sceneLabel(id))}${
    file ? link("environmentFile", fileName(file.id).replace(/\.asset$/, ""), { key: id, title: l10n.t("Open {0}", file.id) }) : ""}${changedText(valuesOf(place))}<small class="brief">${
    h(briefText(brief, { nameOf: sceneLabel }) || l10n.t("None"))}</small></summary>${profile ? profileRow(profile, live) : ""}${fields.map((field) => settingRow(field, live)).join("")}</details>`;
}

/** The places of a scope; nothing without one. */
function scopeHtml(id: EnvironmentFormSection["scope"], title: string, places: Place[], live: boolean): string {
  if (!places.length) return "";
  return `<details class="scope" data-key="scope:${id}" open><summary>${h(title)}${changedText(places.flatMap(valuesOf))}</summary>${
    places.map((place) => placeHtml(place, live)).join("")}</details>`;
}

export function environmentHtml({ platform, platforms, quality, qualityLevels, volumeProfile, sections }: EnvironmentForm, context: ShaderContext, live: boolean): string {
  const { environment: previewed, project, rendering } = context;
  const settingsChanged = previewed.some(({ key }) => key !== "quality" && key !== "platform");
  const notes = [
    ...(rendering.connected ? [l10n.t("The values are those Unity has now, saved or not.")] : []),
    ...project.unmeasured.map(({ product, version, used }) => l10n.t("{0} {1} is not measured yet: the rules of {0} {2} are used.", product, version, used)),
  ];
  const of = (scope: EnvironmentFormSection["scope"]) => sections.filter((section) => section.scope === scope)
    .map((section): Place => ({ ...section, profile: section.id === "volumes" ? volumeProfile : null }));
  const levelTitle = h(l10n.t("Quality level"));
  const find = h(l10n.t("Find a setting"));
  return [
    notes.length ? `<p class="note">${notes.map(h).join("<br>")}</p>` : "",
    settingRow({ ...platform, label: null, options: platforms.map((id) => [id, id]) }, live, platformSource(context)),
    ...of("platform").flatMap(({ fields }) => fields.map((field) => settingRow(field, live))),
    qualityLevels.length ? `<h3>${levelTitle}</h3><div role="radiogroup" aria-label="${levelTitle}">${
      qualityLevels.map((level) => levelHtml(level, quality, settingsChanged, live)).join("")}</div>` : "",
    `<p class="note">${h(l10n.t("Quality level: {0}, {1}", qualityText(context), qualitySource(context)))}<br>${
      h(l10n.t("Changes apply to the whole project {0}.", projectName(project.root)))}</p>`,
    `<div class="tools"><input type="search" id="find-setting" data-find-setting placeholder="${find}" aria-label="${find}">
<div class="line"><label class="advanced">${h(l10n.t("Changed only"))} <input type="checkbox" role="switch" class="switch" data-only-changed></label>${
  previewed.length && live ? link("resetEnvironment", l10n.t("Undo changes ({0})", previewed.length), { mine: true }) : ""}</div></div>`,
    of("level").length ? scopeHtml("level", l10n.t("Quality level · {0}", qualityText(context)), of("level"), live)
      : `<p class="note">${h(l10n.t("The project does not use URP: only the Player settings change its shaders."))}</p>`,
    scopeHtml("project", l10n.t("The whole project"), of("project"), live),
    scopeHtml("scene", l10n.t("Scene and camera, assumed"), of("scene"), live),
    `<p class="note" data-no-setting hidden>${h(l10n.t("No setting matches."))}</p>`,
  ].join("");
}
