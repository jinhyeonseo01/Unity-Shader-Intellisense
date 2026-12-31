# Shader IntelliSense for Unity: the plugin for AI tools

Lets an AI tool ask the analyzer of [Shader IntelliSense for Unity](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense) while it writes shaders. It reads the Unity project on your disk, with the packages the project really has.

It needs [Node.js](https://nodejs.org/) 22 or later. The VS Code extension is not needed.

## Install

In Claude Code:

```text
/plugin marketplace add https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/releases/latest/download/marketplace.json
/plugin install shader-intellisense@clerin
```

To update it, run `/plugin marketplace update clerin`, then `claude plugin update shader-intellisense@clerin` in a terminal.

For Codex, Cursor and other tools that take MCP servers, unpack `shader-intellisense-plugin-<version>.zip` of the [latest release](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense/releases/latest) and register the server in it. In Codex:

```text
codex mcp add shaderis -- node "<folder>/dist/shaderis.cjs" mcp
```

Elsewhere, in the settings for MCP servers:

```json
{
  "mcpServers": {
    "shaderis": { "command": "node", "args": ["<folder>/dist/shaderis.cjs", "mcp"] }
  }
}
```

## What is in it

| Part | What it does |
|---|---|
| MCP server and command `shaderis` | Answer questions: `check`, `symbol`, `context`, `uses`, `rename`, `variants`, `template`, `compile`, `status` |
| Skill `shaders-for-unity` | Tells the AI in which order to ask, and how to read the answers |
| Hooks | Check a shader after each edit, and all changed ones under their keywords before the work ends |

Only Claude Code gets the skill and the hooks. `shaderis --help` lists the commands.

## Good to know

- The first question in a project makes an index, which takes about 20 seconds for a URP project. It is kept in `%LOCALAPPDATA%\shaderis`, `~/Library/Caches/shaderis` or `~/.cache/shaderis`.
- It changes no file of yours. Only `template --to` writes, and only new files.
- "No problems found" is not proof that a shader compiles: Unity decides that. `compile` asks the open Unity editor, and needs the [Unity package](https://github.com/jinhyeonseo01/Unity-Shader-Intellisense#3-install-the-unity-package-optional).
- The plugin itself sends nothing anywhere. Its answers, which can hold code of your project, go to the AI tool that asked.
- Made for Unity 6000.7 or later. Older projects are analyzed as Unity 6000.7.

Apache License 2.0. Unity is a trademark of Unity Technologies. This project is not affiliated with or endorsed by Unity Technologies.
