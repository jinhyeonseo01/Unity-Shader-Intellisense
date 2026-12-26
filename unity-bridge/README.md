# Shader IntelliSense bridge for Unity

An optional, editor-only package for the VS Code extension [Shader IntelliSense for Unity](https://marketplace.visualstudio.com/items?itemName=clerin.shader-intellisense-for-unity). It needs Unity 6000.7 or later.

- Double-click a shader in Unity to open it in VS Code. Scripts still open in Unity's External Script Editor.
- The first shader you open this way also shows the extension's sidebar, and its dashboard in a tab behind the shader. That happens once per project.
- **Assets > Open Shader in VS Code** opens the selected shader or Shader Graph, or the one of the selected material. Of a graph it shows the code Unity makes of it. **Open in VS Code** in the inspector of each of them does the same.
- **Window > Shader IntelliSense** shows the selected material's shader and keywords, the environment, and the messages of the shader compiler, each of which opens at its line in VS Code. Warnings in Unity's own packages are left out. **Compile Test** tries whether the passes the material is drawn with compile, and shows which of them fail.
- The extension follows the quality level, the graphics API and the URP settings as they are in Unity, also before you save them.
- A shader can follow the material selected in Unity, with the keywords it has now. Turn it on in the extension's sidebar.
- **Select in Unity** in the sidebar's material list selects the material in the editor.
- The code of a Shader Graph is read as any other shader in VS Code, and an HLSL file of a Custom Function node is analyzed in the graph that uses it.
- Unity's built-in shaders and those of Shader Graph are completed and known by name in `Shader.Find`, `Fallback` and `UsePass`.
- Errors of Unity's shader compiler are listed in VS Code's Problems.
- **Compile in Unity** in the extension's variant report compiles a combination of keywords that nothing has drawn yet, and shows its errors, constant buffers and bindings.
- **Compare Preprocessed Output with Unity** shows the code of a pass as the extension and as Unity preprocess it.
- **Preferences > Shader IntelliSense** turns opening or sending off, chooses another VS Code, copies a diagnostics report, and opens this project on GitHub or the extension's page in the Marketplace.

What goes between Unity and VS Code are files in the project's `Library/ShaderIntelliSense` folder. They are deleted when Unity quits.

The package adds nothing to a player, changes no asset or project setting, and uses no network.
