// The steps check-unity-bridge.mjs asks for (see BridgeDriver.cs).

using System.Linq;
using UnityEditor;
using UnityEngine;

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

    public static string Refresh() { AssetDatabase.Refresh(); return ""; }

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

    public static string UndoLast() { Undo.PerformUndo(); return ""; }
    public static string Save() { AssetDatabase.SaveAssets(); return ""; }

    public static string DiagnosticsReport() => (string)TypeCache.GetMethodsWithAttribute<SettingsProviderAttribute>()
        .Single(method => method.DeclaringType.FullName == "Clerin.ShaderIntelliSense.BridgeSettingsPage")
        .DeclaringType.Assembly.GetType("Clerin.ShaderIntelliSense.DiagnosticsReport").GetMethod("Create").Invoke(null, null);
}
