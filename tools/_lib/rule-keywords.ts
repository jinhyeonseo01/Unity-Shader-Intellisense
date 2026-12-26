// Which keywords the rules of a version of URP can turn on. The rules are
// functions, so this asks them: with every pair of values, since one setting
// often counts only with another.
import { ENVIRONMENT_FIELDS, fieldValues, withSetting } from "../../libs/engine/src/profile/environment-fields";
import { DEFAULT_SCENE_ASSUMPTIONS, PC_TEMPLATE_SETTINGS, type RenderingEnvironment } from "../../libs/engine/src/profile/rendering-environment";
import { fieldIn, resolveRenderingKeywords, type UrpVersion } from "../../libs/engine/src/profile/urp-versions";

export function ruleKeywords(urp: UrpVersion): Set<string> {
  const template: RenderingEnvironment = { settings: PC_TEMPLATE_SETTINGS, scene: DEFAULT_SCENE_ASSUMPTIONS };
  const changes = ENVIRONMENT_FIELDS.filter(({ key }) => !key.startsWith("engine.")).flatMap((field) => fieldIn(urp, field) ?? [])
    .flatMap((field) => fieldValues(field).map((value) => [field.key, value] as const));
  const found = new Set<string>();
  for (const first of changes) {
    for (const second of changes) {
      const environment = [first, second].reduce((values, [key, value]) => withSetting(values, key, value), template);
      for (const pass of ["forward", "gbuffer", "depth-normals"] as const) {
        for (const name of resolveRenderingKeywords(environment, "d3d12", pass, urp)) found.add(name);
      }
    }
  }
  return found;
}
