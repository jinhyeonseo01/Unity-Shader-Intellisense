// The steps check-unity-bridge.mjs asks for (see BridgeDriver.cs).

using System.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.UIElements;

public static class BridgeSteps
{
    const string Prefix = "Clerin.ShaderIntelliSense.";

    public static string Ready() => Application.unityVersion;
    public static string Quit()
    {
        // The settings belong to the user of this computer, not to the project.
        foreach (var key in new[] { "OpenShaders", "VsCodePath", "SendState" }) EditorPrefs.DeleteKey(Prefix + key);
        EditorApplication.delayCall += () => EditorApplication.Exit(0);
        return "";
    }

    public static string SetVsCode(string path) { EditorPrefs.SetString(Prefix + "VsCodePath", path); return ""; }
    public static string SetOpenShaders(string on) { EditorPrefs.SetBool(Prefix + "OpenShaders", on == "on"); return ""; }

    public static string SetSendState(string on) { EditorPrefs.SetBool(Prefix + "SendState", on == "on"); return ""; }

    /// <summary>Compiles the scripts again and loads them anew, as after a change of one.</summary>
    public static string Recompile() { EditorApplication.delayCall += () => UnityEditor.Compilation.CompilationPipeline.RequestScriptCompilation(UnityEditor.Compilation.RequestScriptCompilationOptions.CleanBuildCache); return ""; }

    /// <summary>"path", or "path|line": what a double-click on an asset or on a message does.</summary>
    public static string OpenAsset(string argument)
    {
        var parts = argument.Split('|');
        var asset = AssetDatabase.LoadMainAssetAtPath(parts[0]);
        return (parts.Length > 1 ? AssetDatabase.OpenAsset(asset, int.Parse(parts[1])) : AssetDatabase.OpenAsset(asset)).ToString();
    }

    /// <summary>Selects an asset and runs the item of its context menu.</summary>
    public static string OpenFromMenu(string path)
    {
        Selection.activeObject = AssetDatabase.LoadMainAssetAtPath(path);
        return EditorApplication.ExecuteMenuItem("Assets/Open Shader in VS Code").ToString();
    }

    /// <summary>"path|shader": a material asset with a shader.</summary>
    public static string CreateMaterial(string argument)
    {
        var parts = argument.Split('|');
        AssetDatabase.CreateAsset(new Material(Shader.Find(parts[1])), parts[0]);
        return "";
    }

    // Once the answer is written: each ends with the scripts being loaded anew.
    public static string RemovePackage(string name) { EditorApplication.delayCall += () => UnityEditor.PackageManager.Client.Remove(name); return ""; }
    public static string AddPackage(string identifier) { EditorApplication.delayCall += () => UnityEditor.PackageManager.Client.Add(identifier); return ""; }

    public static string Refresh() { AssetDatabase.Refresh(); return ""; }

    /// <summary>The names Unity has of shaders that no .shader file declares, one on each line. Loads every shader.</summary>
    public static string ShadersWithoutSource() => string.Join("\n", ShaderUtil.GetAllShaderInfo().Select(info => info.name)
        .Where(name => !AssetDatabase.GetAssetPath(Shader.Find(name)).EndsWith(".shader")).Distinct());

    /// <summary>How many shaders of Shader Graph are in memory. "unload" takes away those that nothing uses first.</summary>
    public static string LoadedGraphs(string argument)
    {
        if (argument == "unload") EditorUtility.UnloadUnusedAssetsImmediate();
        return Resources.FindObjectsOfTypeAll<Shader>().Count(shader => AssetDatabase.GetAssetPath(shader).EndsWith(".shadergraph")).ToString();
    }

    /// <summary>Draws a cube with the shader, which compiles the variant it needs.</summary>
    public static string Draw(string path)
    {
        UnityEditor.SceneManagement.EditorSceneManager.NewScene(UnityEditor.SceneManagement.NewSceneSetup.EmptyScene);
        var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
        cube.GetComponent<Renderer>().sharedMaterial = new Material(AssetDatabase.LoadAssetAtPath<Shader>(path));
        var camera = new GameObject("Camera").AddComponent<Camera>();
        camera.transform.position = new Vector3(0, 0, -5);
        camera.targetTexture = new RenderTexture(64, 64, 24);
        camera.Render();
        return "";
    }

    /// <summary>"path|text": the variants of which Unity's messages with the text are, one on each line.</summary>
    public static string VariantsWith(string argument)
    {
        var parts = argument.Split('|');
        return string.Join("\n", ShaderUtil.GetShaderMessages(AssetDatabase.LoadAssetAtPath<Shader>(parts[0])).Where(message => message.message.Contains(parts[1]))
            .Select(message => message.messageDetails.Split('\n')[0]).Distinct());
    }

    /// <summary>Selects assets, or a cube in the scene that uses a material: "scene|path".</summary>
    public static string Select(string argument)
    {
        var parts = argument.Split('|');
        if (parts[0] != "scene")
        {
            Selection.objects = parts.Select(AssetDatabase.LoadMainAssetAtPath).ToArray();
            return "";
        }
        var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
        cube.GetComponent<Renderer>().sharedMaterial = AssetDatabase.LoadAssetAtPath<Material>(parts[1]);
        Selection.activeObject = cube;
        return "";
    }

    /// <summary>"path|keyword|on": what the material's inspector does.</summary>
    public static string SetKeyword(string argument)
    {
        var parts = argument.Split('|');
        var material = AssetDatabase.LoadAssetAtPath<Material>(parts[0]);
        Undo.IncrementCurrentGroup();
        Undo.RecordObject(material, "keyword");
        if (parts[2] == "on") material.EnableKeyword(parts[1]);
        else material.DisableKeyword(parts[1]);
        EditorUtility.SetDirty(material);
        Undo.FlushUndoRecordObjects();
        return "";
    }

    /// <summary>"path|property|value": what the inspector of a settings asset does. The object is the one of the file that has the property.</summary>
    public static string SetSetting(string argument)
    {
        var parts = argument.Split('|');
        foreach (var item in AssetDatabase.LoadAllAssetsAtPath(parts[0]))
        {
            using var serialized = new SerializedObject(item);
            var property = serialized.FindProperty(parts[1]);
            if (property == null) continue;
            Undo.IncrementCurrentGroup();
            if (property.propertyType == SerializedPropertyType.Boolean) property.boolValue = parts[2] == "1";
            else property.intValue = int.Parse(parts[2]);
            serialized.ApplyModifiedProperties();
            return "";
        }
        throw new System.Exception($"{parts[0]} has no {parts[1]}");
    }

    /// <summary>The level by its index. "|touch" marks every settings file as changed, which has Unity's word for all of them told.</summary>
    public static string SetQuality(string argument)
    {
        var parts = argument.Split('|');
        QualitySettings.SetQualityLevel(int.Parse(parts[0]), true);
        if (parts.Length > 1)
            foreach (var path in AssetDatabase.FindAssets("", new[] { "Assets/Settings" }).Select(AssetDatabase.GUIDToAssetPath).Append("ProjectSettings/QualitySettings.asset").Append("ProjectSettings/GraphicsSettings.asset"))
                foreach (var item in AssetDatabase.LoadAllAssetsAtPath(path)) if (item) EditorUtility.SetDirty(item);
        return "";
    }

    public static string UndoLast() { Undo.PerformUndo(); return ""; }
    public static string Save() { AssetDatabase.SaveAssets(); return ""; }

    /// <summary>What a look for changes costs the editor while nothing changes, in microseconds.</summary>
    public static string IdleCost()
    {
        const int Times = 1000;
        var send = TypeCache.GetTypesDerivedFrom<AssetPostprocessor>().First(type => type.Assembly.GetName().Name == "Clerin.ShaderIntelliSense.Editor")
            .Assembly.GetType("Clerin.ShaderIntelliSense.EditorSession").GetMethod("Send", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static);
        var argument = new object[] { false };
        var watch = System.Diagnostics.Stopwatch.StartNew();
        for (var i = 0; i < Times; i++) send.Invoke(null, argument);
        return ((int)(watch.Elapsed.TotalMilliseconds * 1000 / Times)).ToString();
    }

    static EditorWindow Window() => Resources.FindObjectsOfTypeAll<EditorWindow>().Single(window => window.GetType().Name == "ShaderWindow");

    public static string OpenWindow() => EditorApplication.ExecuteMenuItem("Window/Shader IntelliSense").ToString();
    public static string CloseWindow() { Window().Close(); return ""; }

    /// <summary>Every text of the window, one on each line.</summary>
    public static string WindowText() => string.Join("\n", Window().rootVisualElement.Query<TextElement>().ToList().Select(element => element.text).Where(text => !string.IsNullOrEmpty(text)));

    /// <summary>Presses the button of the window that has a text in it.</summary>
    public static string PressInWindow(string text)
    {
        var button = Window().rootVisualElement.Query<Button>().ToList().First(button => button.Query<TextElement>().ToList().Any(element => element.text.Contains(text)));
        using var press = NavigationSubmitEvent.GetPooled();
        press.target = button;
        button.SendEvent(press);
        return "";
    }

    public static string DiagnosticsReport() => (string)TypeCache.GetMethodsWithAttribute<SettingsProviderAttribute>()
        .Single(method => method.DeclaringType.FullName == "Clerin.ShaderIntelliSense.BridgeSettingsPage")
        .DeclaringType.Assembly.GetType("Clerin.ShaderIntelliSense.DiagnosticsReport").GetMethod("Create").Invoke(null, null);
}
