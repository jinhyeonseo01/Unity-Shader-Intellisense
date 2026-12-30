// Where resources and the members of constant buffers are put: `register(t0)`
// and `packoffset(c0.x)`.

import type { Binding, CBufferDecl, Declarator, VarDecl } from "../hlsl/ast";
import { message, type Message } from "../text/message";
import { bytesInBuffer, REGISTER_BYTES } from "../types/buffer-layout";
import { typeToString } from "../types/type";
import type { Report, Unit } from "./finding";
import { elementOf } from "./type-rules";

/** The kinds of register that objects are in. For others, and for numbers, one of the compilers takes any. */
const REGISTERS: ReadonlyArray<readonly [object: RegExp, letters: string]> = [
  [/^(?:RW|RasterizerOrdered|Append|Consume)/, "u"],
  [/^(?:Texture|sampler)/i, "ts"],
  [/^(?:Buffer|StructuredBuffer|ByteAddressBuffer|tbuffer)$/, "t"],
  [/^(?:ConstantBuffer|cbuffer)$/, "b"],
];
const COMPONENT_BYTES = 4;

const textOf = ({ kind, args }: Binding) => `${kind}(${args.join(", ")})`;

type RegisterRules = {
  /** `packed`: it is a member of a constant buffer. */
  variable: (decl: VarDecl, packed?: boolean) => void;
  buffer: (decl: CBufferDecl) => void;
};

export function registerRules({ bound: { tokenTypes } }: Unit, report: Report): RegisterRules {
  const at = ({ first, last }: Binding, text: Message) => report({ code: "HLSL_REGISTER", first, last, message: text });

  const registers = (bindings: readonly Binding[], object: string, shown: string) => {
    const letters = REGISTERS.find(([names]) => names.test(object))?.[1];
    let earlier: Binding | undefined;
    for (const binding of bindings) {
      if (binding.kind !== "register") continue;
      // `register(ps_5_0, t0)` is for one profile, `space1` is no register.
      const profile = binding.args.length > 1 && /^[a-z]+_\d/i.test(binding.args[0]);
      const register = binding.args[profile ? 1 : 0];
      if (letters && /^[a-z]\d*(?:\[\d+\])?$/i.test(register) && !letters.includes(register[0].toLowerCase())) {
        at(binding, message("hlsl.register", { type: shown, expected: [...letters].join("/"), register }));
      }
      if (profile) continue;
      if (earlier && textOf(earlier) !== textOf(binding)) at(binding, message("hlsl.registerTwice", { register: earlier.args[0] }));
      earlier ??= binding;
    }
  };

  const packOf = (bindings: readonly Binding[]) => bindings.find(({ kind }) => kind === "packoffset");
  const misplaced = (bindings: readonly Binding[]) => {
    const pack = packOf(bindings);
    if (pack) at(pack, message("hlsl.packPlace"));
  };

  // Members that share a place are left out: FXC takes them where no entry reads both.
  const placed = ({ nameToken, name }: Declarator, pack: Binding) => {
    const [place] = pack.args;
    const [register, component, ...more] = place.toLowerCase().split(".");
    if (register && !register.startsWith("c") || more.length || (component !== undefined && !/^[xyzwrgba]$/.test(component))) {
      at(pack, message("hlsl.packFormat"));
      return;
    }
    const type = tokenTypes.get(nameToken);
    const size = type && bytesInBuffer(type);
    if (!type || !size) return;
    const inside = component === undefined ? 0 : ("xyzwrgba".indexOf(component) % 4) * COMPONENT_BYTES;
    if (inside && (type.k === "array" || type.k === "matrix" || inside + size > REGISTER_BYTES)) {
      at(pack, message("hlsl.packCrossing", { name }));
    }
  };

  return {
    variable: ({ declarators }, packed = false) => {
      for (const { bindings, nameToken } of declarators) {
        if (!bindings.length) continue;
        if (!packed) misplaced(bindings);
        const type = elementOf(tokenTypes.get(nameToken));
        if (type) registers(bindings, type.k === "object" ? type.name : "", typeToString(type));
      }
    },
    buffer: ({ bindings, keyword, members }) => {
      misplaced(bindings);
      registers(bindings, keyword, keyword);
      for (const member of members.flatMap((decl) => (decl.kind === "VarDecl" ? decl.declarators : []))) {
        const pack = packOf(member.bindings);
        if (pack) placed(member, pack);
      }
    },
  };
}
