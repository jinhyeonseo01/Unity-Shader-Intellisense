// Events between the IDE and the Graph page on the graph root element.

/** IDE → graph: center the graph on a file (the files panel picked it). */
export const SHADER_REFGRAPH_SET_ROOT_EVENT = "shader-refgraph:set-root";
/** Graph → IDE: the graph's file or settings changed (persist the session, mark the file). */
export const SHADER_REFGRAPH_STATE_CHANGED_EVENT = "shader-refgraph:state-changed";

export type ShaderRefGraphSetRootDetail = { fileId: string };
export type ShaderRefGraphStateChangedDetail = { fileId: string };

export function dispatchShaderRefGraphSetRoot(target: EventTarget, detail: ShaderRefGraphSetRootDetail): void {
  target.dispatchEvent(new CustomEvent<ShaderRefGraphSetRootDetail>(SHADER_REFGRAPH_SET_ROOT_EVENT, { detail }));
}

export function dispatchShaderRefGraphStateChanged(target: EventTarget, detail: ShaderRefGraphStateChangedDetail): void {
  target.dispatchEvent(new CustomEvent<ShaderRefGraphStateChangedDetail>(SHADER_REFGRAPH_STATE_CHANGED_EVENT, { detail }));
}
