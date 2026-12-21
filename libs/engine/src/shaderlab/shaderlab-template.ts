const INDENT = "    ";

export type ShaderPass = {
  name: string;
  lightMode?: string;
  state?: string;
  pragmas: string;
  body: string;
  tail?: string;
};

export function indentBlock(text: string, depth: number): string {
  const pad = INDENT.repeat(depth);
  return text.split("\n").map((line) => (line ? pad + line : line)).join("\n");
}

export function renderShaderPass(p: ShaderPass): string {
  const head = ['Name "' + p.name + '"'];
  if (p.lightMode) head.push('Tags { "LightMode" = "' + p.lightMode + '" }');
  if (p.state) head.push(p.state);
  const program = [p.pragmas, p.body, p.tail].filter(Boolean).join("\n\n");
  return ["Pass", "{", indentBlock(head.join("\n"), 1), "", INDENT + "HLSLPROGRAM",
    indentBlock(program, 1), INDENT + "ENDHLSL", "}"].join("\n");
}
