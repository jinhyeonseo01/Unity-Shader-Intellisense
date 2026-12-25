// What the engine tells a person, as a key and the values to fill in. It
// chooses no language: whoever shows a message formats it with a table of its
// language, and with this English one where that table has no text.

export const MESSAGES = {
  // Preprocessor
  "pp.unterminatedMacro": "unterminated invocation of macro '{name}'",
  "pp.unterminatedConditional": "unterminated conditional directive",
  "pp.withoutIf": "#{directive} without #if",
  "pp.afterElse": "#{directive} after #else",
  "pp.errorDirective": "#error {text}",
  "pp.unknownDirective": "unknown directive #{directive}",
  "pp.badCondition": "cannot evaluate #if expression: {reason}",
  "pp.macroNameMissing": "macro name missing",
  "pp.malformedInclude": "malformed #include",
  "pp.includeNotFound": "include not found: {path}",
  "pp.includeDepth": "include depth limit exceeded",
  "pp.includeUnreadable": "cannot read include: {path}",
  "expr.unexpectedEnd": "unexpected end of expression",
  "expr.invalidNumber": "invalid number '{text}'",
  "expr.missingParen": "missing ')'",
  "expr.unexpectedToken": "unexpected token '{text}'",
  "expr.divisionByZero": "division by zero",
  "expr.missingColon": "missing ':' in conditional expression",
  "expr.empty": "empty expression",
  // HLSL syntax
  "hlsl.expected": "expected '{text}'",
  "hlsl.expectedRayFlags": "expected ray query flags",
  "hlsl.expectedName": "expected a name",
  "hlsl.expectedParameterType": "expected parameter type",
  "hlsl.malformedTypedef": "malformed typedef",
  "hlsl.unexpectedToken": "unexpected token '{text}'",
  "hlsl.expectedBody": "expected '{' or ';' after a function's parameters",
  "hlsl.expectedExpression": "expected an expression",
  "hlsl.unexpectedEnd": "unexpected end of input",
  "hlsl.unexpectedInExpression": "unexpected token '{text}' in expression",
  "hlsl.expectedMember": "expected member name",
  // HLSL names and types
  "hlsl.new": "HLSL constructs without 'new'.",
  "hlsl.newType": "HLSL constructs without 'new', and its type for C# '{name}' is '{hlsl}'.",
  "hlsl.csharpType": "'{name}' is a C# type. HLSL writes '{hlsl}'.",
  "hlsl.csharpMember": "'{name}' is C#. HLSL writes '{hlsl}'.",
  "hlsl.unknownType": "Unknown type '{name}'.",
  "hlsl.constructorArity": "'{type}' takes {expected} components; {given} given.",
  "hlsl.noOverload": "No overload of '{name}' takes ({args}).",
  "hlsl.candidate": "Candidate: {signature}",
  "hlsl.swizzle": "'{name}' is not a swizzle of {type}.",
  "hlsl.unknownMember": "'{type}' has no member '{name}'.",
  "hlsl.inactiveMember": "'{type}' declares '{name}' only in code that is inactive here.",
  "hlsl.truncation": "Implicit truncation of {from} to {to}.",
  "hlsl.unresolved": "'{name}' is not declared in this unit.",
  "hlsl.entryNotFound": "'#pragma {stage}' names '{name}', which is not a function of this program.",
  "hlsl.unusedLocal": "'{name}' is never used.",
  "hlsl.availableThrough": "'{name}' is available through {headers}.",
  "inactive.branch": "Inactive: the preprocessor skips this branch.",
  "inactive.argument": "Inactive: the expansion of {macro} drops this argument.",
  "variant.keywords": "Seen with {keywords}.",
  "variant.material": "Seen with {keywords}, as in {material}.",
  "variant.pass": "Seen in the pass {pass}.",
  "variant.declared": "{keyword} is declared here.",
  "variant.host": "The pass {pass} is here.",
  "csharp.noProperty": "'{shader}' has no property '{name}'.",
  "csharp.noKeyword": "No pass of '{shader}' declares the keyword '{name}'.",
  "shaderName.notFound": "\"{name}\" was not found in this project’s indexed ShaderLab sources.",
  "graph.functionMissing": "{graph} calls '{name}', which this file does not declare.",
  "graph.argumentCount": "{graph} calls '{name}' with {count} arguments, but it takes {expected}.",
  "graph.argumentType": "{graph} connects '{slot}' ({type}) to the parameter '{parameter}' ({expected}) of '{name}', and HLSL does not convert one to the other.",
  "graph.notOutput": "{graph} reads its output '{slot}' from the parameter '{parameter}' of '{name}', which is not 'out'.",
  "graph.notInput": "{graph} gives its input '{slot}' to the parameter '{parameter}' of '{name}', which is 'out'.",
  "graph.generated": "Unity made this code of {graph}. It cannot be edited here: change the graph in Unity.",
  "graph.absent": "Unity makes the code of this graph. It is shown here when the project is open in Unity and has the Unity package of this extension. The dashboard says how to add it.",
  "graph.closed": "Unity makes the code of this graph. It is shown here when the project is open in Unity.",
  "graph.missing": "Unity does not have this graph yet. Go back to Unity to import it.",
  "graph.unknown": "The Unity package in this project has another version than this extension, so the code Unity makes of the graph cannot be shown. The dashboard says how to update it.",
  "graph.refused": "Unity did not give the code it makes of this graph: {reason}",
  "graph.keywords": "Keywords: {keywords}",
  "graph.functions": "Functions in HLSL files: {functions}",
  "rename.propertyTaken": "{file} already has a property '{name}'.",
  "rename.propertyKeyword": "'{name}' gives its name to {keywords}. Name the keyword in the attribute first.",
  "rename.usedOutside": "{file} uses '{name}' by name and would lose it.",
  "rename.notSearched": "The project is too large to look for other uses of '{name}'.",
  "rename.tooManyVariants": "{file} compiles the lines that use '{name}' under {count} keyword combinations, too many to check.",
  "rename.sharedUse": "{file} uses '{name}' for different declarations, depending on the shader or its keywords.",
  "rename.nameInUse": "'{name}' is already a name in these shaders.",
  "rename.readOnly": "{file} uses '{name}' and cannot be edited.",
  "rename.unconfirmed": "Not every use of '{name}' could be confirmed, so nothing was renamed.",
  "rename.needsProject": "Open the folder of the Unity project to rename a keyword.",
  "rename.needsPackages": "Some packages of the project are not on disk. Open the project in Unity once, then rename the keyword.",
  "rename.needsIndex": "The project is still being indexed. Rename the keyword when that has finished.",
  "rename.noIndex": "Renaming a keyword needs the project index, which is turned off or failed. The dashboard says more.",
  "rename.keywordOfUnity": "Unity or its render pipeline turns on '{name}' by this name.",
  "rename.keywordInPackage": "{file} uses '{name}' too, and a package file cannot be edited.",
  "rename.keywordInspector": "{editor}, the inspector of '{shader}', comes from a package, and the package uses '{name}' by name.",
  "rename.keywordOfProperty": "'{name}' is made of the property '{property}' and an item of its list. The new name has to start with {prefix} and have no lower case letters. To change the start, rename the property.",
  "rename.inspectorUnknown": "The code of {editor}, the inspector of '{shader}', was not found whole. If it turns on '{name}', the material loses the keyword.",
  "rename.assetsNotSearched": "The project is too large to look for '{name}' in all scenes and prefabs.",
  "rename.leftReadOnly": "{file} keeps '{name}': the file is read-only.",
  "rename.leftUnsure": "{file} keeps '{name}'. Check whether it is this keyword.",
  "rename.includeMissing": "{file} includes a file that was not found. If that file uses '{name}', change it by hand.",
  "rename.graphKeyword": "{graph} uses the changed code. If it has the keyword '{name}', change it in the graph too.",
  "rename.groupShaders": "Shader code",
  "rename.groupScripts": "C# strings for these shaders",
  "rename.groupOtherScripts": "C# strings that may be for another shader",
  "rename.groupVariants": "Shader variant collections",
  "rename.groupMaterials": "Materials (save them in Unity first)",
  "rename.groupEmbedded": "Materials in scenes and prefabs (save them in Unity first)",
  "rename.unknownShader": "The code does not show which shader the string is for.",
  "rename.saveFirst": "A change Unity has not saved is lost when this file changes. Save in Unity before you apply this.",
  "urt.raygenHeader": "The Unity Core {backend} ray generation header could not be loaded.",
  // Quick fixes
  "fix.write": "Write '{text}'",
  "fix.addInclude": "Add {includes}",
  "fix.removeNew": "Remove 'new'",
  "fix.remove": "Remove '{name}'",
  "fix.fillComponent": "Fill the missing component with 0",
  "fix.fillComponents": "Fill the missing components with 0",
  "fix.declareScaleOffset": "Declare '{name}' in UnityPerMaterial",
  "fix.copyBuffer": "Write the UnityPerMaterial of the pass {pass}",
  "fix.declareKeyword": "Declare {keywords} in the pass {pass}",
  // ShaderLab
  "sl.unterminatedComment": "Unterminated comment.",
  "sl.unterminatedString": "Unterminated string.",
  "sl.unclosedProgram": "'{opener}' has no closing {closer}.",
  "sl.oneShader": "A .shader file holds one Shader.",
  "sl.programOutsidePass": "A program block belongs in a Pass.",
  "sl.oneProgram": "A Pass has one program block.",
  "sl.expected": "Expected {expected}, found {found}.",
  "sl.expectedBlock": "Expected '{' after '{owner}', found {found}.",
  "sl.unexpected": "Unexpected {found}.",
  "sl.endOfFile": "the end of the file",
  "sl.lodNumber": "the LOD number",
  "sl.propertyName": "a property name",
  "sl.propertyType": "the property type",
  "sl.number": "a number",
  "sl.shaderName": "the shader name",
  "sl.fallbackName": "the fallback shader name, or Off",
  "sl.editorName": "the editor class name",
  "sl.pipelineType": "the render pipeline asset type",
  "sl.dependencyName": "the dependency name",
  "sl.usePass": "the pass, as \"Shader/PASS\"",
  "sl.passName": "the pass name",
  "sl.versionRange": "the version range",
  "sl.displayName": "the display name",
  "sl.unknownPropertyType": "Unknown property type '{name}'.",
  "sl.propertyDefault": "Invalid default for a {type} property.",
  "sl.unclosed": "This '{text}' is not closed.",
  "sl.unknownCommand": "Unknown ShaderLab command '{name}'.",
  "sl.badValue": "Invalid value '{value}' for {command}.",
  "sl.noBlock": "'{command}' takes no block.",
  "sl.programEnd": "'{opener}' ends with {closer}.",
  // Material properties and HLSL
  "sl.propertyReadsZero": "The {property} property '{name}' does not reach a variable of type {type}, which reads 0.",
  "sl.propertyReadsGray": "The {property} property '{name}' does not reach a variable of type {type}, which samples a gray texture.",
  "sl.propertyHere": "The property is here.",
  "sl.variableHere": "The variable is here.",
  "sl.missingScaleOffset": "'{name}', the tiling and offset of the texture '{texture}', is not declared.",
  "sl.batcherOutside": "The SRP Batcher cannot draw this shader: the material property '{name}' is not in UnityPerMaterial.",
  "sl.batcherNoProperty": "The SRP Batcher cannot draw this shader: '{name}' is in UnityPerMaterial, and Properties does not have it.",
  "sl.batcherDiffers": "The SRP Batcher cannot draw this shader: UnityPerMaterial of the pass {pass} differs from that of {first} ({difference}).",
  "sl.bufferHere": "The buffer of the pass {pass} is here.",
  "sl.toggleUndeclared": "'{name}' turns on {keywords}, which no pass declares.",
} as const;

export type MessageKey = keyof typeof MESSAGES;
export type Message = { key: MessageKey; args?: MessageArgs };
export type MessageArgs = Record<string, string | number | Message>;

// The names a text has in braces. A brace that opens no name stands for itself.
type Placeholders<Text extends string> = Text extends `${string}{${infer Rest}`
  ? Rest extends `${infer Name}}${infer After}` ? (Name extends `${string} ${string}` ? Placeholders<Rest> : Name | Placeholders<After>) : never
  : never;
type ArgsOf<Key extends MessageKey> = Placeholders<(typeof MESSAGES)[Key]>;

/** A message with every value its English text names. */
export function message<Key extends MessageKey>(
  key: Key, ...[args]: [ArgsOf<Key>] extends [never] ? [] : [Record<ArgsOf<Key>, string | number | Message>]
): Message {
  return args ? { key, args } : { key };
}

/** The message as text, from a table that can lack some of the keys. */
export function formatMessage({ key, args = {} }: Message, table: Partial<Record<MessageKey, string>> = MESSAGES): string {
  return (table[key] ?? MESSAGES[key]).replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = args[name];
    return value === undefined ? whole : typeof value === "object" ? formatMessage(value, table) : String(value);
  });
}
