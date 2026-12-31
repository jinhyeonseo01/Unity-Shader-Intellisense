---
name: shaders-for-unity
description: Write, change, fix, port or review Unity shaders (.shader, .compute, .raytrace, .urtshader, .hlsl, .cginc) and the C# that sets their properties and keywords. Use before the first edit of a shader file, and when a Unity shader is pink or does not compile.
---

# Shaders for Unity

`shaderis` reads this project's shaders with the packages it really has. Trust it over memory: shader libraries change between Unity versions, and what you remember may be of another version or of the Built-in render pipeline.

It is there in two forms with the same names and answers: the tools of the `shaderis` MCP server, and the command `shaderis <name> …` in the shell. Use the tools if you have them. For a command, `shaderis <name> --help` tells its arguments. Both need Node.js 22 or later: if neither starts, tell the user that.

## The order of work

1. **Know the project.** `status` tells the Unity and URP versions, and whether Unity can be asked.
2. **Start a new shader from a template.** `template` lists the kinds, and `template shader-urp-lit --to Assets/Snow.shader` writes one. It compiles and has the passes that shadows, depth and normals need. Do not put a shader together from the files of URP: that takes longer to read and forgets passes. To add a pass to a shader that has none of it, `template <kind>` alone gives the code to take it from.
3. **Know the code you change.** `context Assets/A.shader:42` tells the pass, the keywords that are on and why, and the function with its macros written out.
4. **Look a name up before you write it.** `symbol GetMainLight` tells the signature in this version and the include lines, which were tried in an empty pass. Ask it before you open or search a header of a package: open one only for what the answer does not say, at the place on disk that it gives. If the project does not have it, the answer has similar names. Do not write a library function that `symbol` does not find.
5. **Edit.** After an edit of a shader a hook may tell you its problems. Fix them before the next step. Without the hook, run `check <file>`.
6. **Rename with the list.** `rename _Old _New` lists every place, also in C# strings and materials. It changes nothing: make the edits yourself. If the list is not complete, it says why. `uses _Name` only finds.
7. **Finish.** `check --changed --variants` reads what you changed under the other keywords too. If `status` said that Unity is connected, run `compile <file>` for each shader you changed.

## What the answers mean

- **error**: Unity's compilers reject it. Always fix it.
- **warning**: nearly always wrong as well. A name that is not declared is a warning and does not compile. Do not leave one without a reason that you can tell the user.
- **HLSL_HEADER_NEEDS**: a header uses what another one declares. The line is that of its include, and the other goes before it.
- **fix**: with it the problem is gone and no new one appears. Check still that it means what you want.
- **maybe**: guesses. None is known to be right. A member that a struct lacks often has to be added to the struct, not renamed.
- **no problems found**: the analyzer found nothing. That is not proof that it compiles, and says nothing about how it looks.
- **incomplete** and **Not checked**: this is not a pass. Do what the line says, or tell the user what was not checked.
- **with KEYWORD**: the problem is only there with that keyword on or off. It is as real as the others.
- **Unity**: Unity's own compiler said it. Where the two differ, Unity is right.

## Rules

- Say that something compiles in Unity only for the combinations that `compile` lists as compiled. Otherwise say that it was checked without Unity.
- If the same problem is still there after two tries, stop and tell the user what you tried.
- Change only what the task needs. Tell the user about old problems in code you did not touch, and leave them.
- When `compile` says that Unity has not read the file yet, the user has to bring the Unity window to the front, unless the answer names a command for it. Then ask again.
- Files below `Packages/com.unity.` are Unity's, and changes to them are lost. The answers tell where they are on disk, for you to read.
- If a `check` problem is plainly false, do not bend correct code to silence it. Tell the user.
