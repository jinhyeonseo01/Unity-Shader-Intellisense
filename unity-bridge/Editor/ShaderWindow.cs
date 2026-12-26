using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.UIElements;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.UIElements;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>
    /// Window > Shader IntelliSense: what Unity tells the extension, for someone
    /// who works on a material in Unity. It looks for changes only while it is
    /// shown. ShaderWindow.uss has how it looks.
    /// </summary>
    internal sealed class ShaderWindow : EditorWindow
    {
        const string Title = "Shader IntelliSense";
        const string Folder = "Packages/com.clerin.shader-intellisense/Editor/";
        const int MessageLimit = 100;

        public static Texture Logo => AssetDatabase.LoadAssetAtPath<Texture>(Folder + "Icon.png");

        /// <summary>The material shown of several.</summary>
        [SerializeField] string chosen;
        [SerializeField] bool hideErrors, hideWarnings, onlyThisShader;
        int drawn;
        MaterialCheck check;
        Toolbar toolbar;
        ScrollView body;
        VisualElement footer;

        [MenuItem("Window/" + Title)]
        static void Open() => GetWindow<ShaderWindow>();

        void CreateGUI()
        {
            titleContent = new GUIContent(Title, Logo);
            minSize = new Vector2(230, 160);
            rootVisualElement.styleSheets.Add(AssetDatabase.LoadAssetAtPath<StyleSheet>(Folder + "ShaderWindow.uss"));
            rootVisualElement.Add(toolbar = new Toolbar());
            rootVisualElement.Add(body = new ScrollView { horizontalScrollerVisibility = ScrollerVisibility.Hidden });
            rootVisualElement.Add(footer = Box("footer"));
            Draw();
            // A hidden window's schedule stands still.
            rootVisualElement.schedule.Execute(Refresh).Every(100);
        }

        void Refresh()
        {
            if (check is { Running: true }) check.Next();
            if (Stamp() != drawn) Draw();
        }

        int Stamp() => HashCode.Combine(StateFile.Reads, BridgeSettings.SendState, EditorSession.LastSent, check?.Progress);

        void Draw()
        {
            toolbar.Clear();
            body.Clear();
            footer.Clear();
            DrawToolbar();
            if (BridgeSettings.SendState)
            {
                DrawMessages(DrawMaterial());
            }
            else
            {
                DrawEmpty("Not connected to VS Code", "The selected material and the compiler's messages are shown here while Unity sends its state.",
                    new Button(() => BridgeSettings.SendState = true) { text = "Turn On" });
            }
            DrawEnvironment();
            drawn = Stamp();
        }

        void DrawToolbar()
        {
            var send = new ToolbarToggle { text = BridgeSettings.SendState ? "Sending to VS Code" : "Not sending to VS Code", value = BridgeSettings.SendState, tooltip = EditorSession.LastSent == "" ? "Nothing was sent yet" : $"Last sent at {EditorSession.LastSent}" };
            send.RegisterValueChangedCallback(change => BridgeSettings.SendState = change.newValue);
            send.Q(className: Toggle.inputUssClassName).Insert(0, Box(BridgeSettings.SendState ? "sending" : "silent"));
            toolbar.Add(send);
            toolbar.Add(new ToolbarSpacer { flex = true });
            var settings = new ToolbarButton(() => SettingsService.OpenUserPreferences(BridgeSettingsPage.Path)) { tooltip = "Preferences" };
            settings.Add(new Image { image = Icon("SettingsIcon") });
            toolbar.Add(settings);
        }

        /// <summary>Returns the asset of its shader, or null.</summary>
        string DrawMaterial()
        {
            var materials = EditorSession.Selected.Materials;
            if (materials.Length == 0)
            {
                DrawEmpty("No material selected", "Select a material of the project, or an object that uses one.");
                return null;
            }
            static string Key(SelectedMaterials.Entry entry) => $"{entry.guid}/{entry.fileId}";
            var entry = materials.FirstOrDefault(material => Key(material) == chosen) ?? materials[0];
            var shader = AssetDatabase.LoadAssetAtPath<Shader>(entry.shader);
            var section = Add(body, Box("material"));

            var head = Add(section, Box("head"));
            head.Add(Preview(Materials.Find(entry.guid, entry.fileId)));
            var names = Add(head, Box("names"));
            if (materials.Length > 1)
            {
                var choice = new PopupField<SelectedMaterials.Entry>(materials.ToList(), entry, material => material.name, material => material.name) { tooltip = $"{materials.Length} materials are selected" };
                choice.RegisterValueChangedCallback(change =>
                {
                    chosen = Key(change.newValue);
                    Draw();
                });
                names.Add(choice);
            }
            else
            {
                names.Add(Text(entry.name, "name", entry.path));
            }
            names.Add(Text(shader ? shader.name : Path.GetFileName(entry.shader), "dim", entry.shader));

            var words = Add(section, Box("chips"));
            foreach (var keyword in entry.keywords)
            {
                var chip = Add(words, Text(keyword, "chip", keyword));
                chip.selection.isSelectable = true;
            }
            if (entry.keywords.Length == 0) words.Add(Text("No keywords are on", "dim"));
            if (entry.unsaved) words.Add(Text("Not saved", "unsaved", "The file of the material has other keywords"));

            var of = $"{StateFile.ImportCount} {QualitySettings.GetQualityLevel()} {JsonUtility.ToJson(entry)}";
            if (check?.Of != of) check = null;
            var actions = Add(section, Box("actions"));
            var open = new Button(() => ShaderOpener.Open(entry.shader, 1, 1)) { text = "Open in VS Code" };
            open.SetEnabled(ShaderOpener.CanOpen(entry.shader));
            actions.Add(open);
            var compile = new Button(() =>
            {
                check = new MaterialCheck(entry, of);
                Draw();
            }) { text = "Compile Test", tooltip = "Tries whether the passes this material is drawn with compile, under its keywords and those that are on for all shaders. It changes nothing." };
            compile.SetEnabled(shader && check is not { Running: true });
            actions.Add(compile);
            if (check != null) DrawCheck(section);
            return entry.shader;
        }

        void DrawCheck(VisualElement section)
        {
            var result = Add(section, Box("result"));
            var line = Add(result, Box("line"));
            if (!check.Running) line.Add(new Image { image = Icon(check.Failed ? "console.erroricon.sml" : "TestPassed") });
            line.Add(Text(check.Summary));
            if (check.Running) Add(Add(result, Box("progress")), Box("done")).style.width = Length.Percent(check.Progress * 100);
            var passes = Add(result, Box("chips"));
            foreach (var pass in check.Passes)
            {
                var chip = Add(passes, Text(pass.Name, "chip"));
                chip.AddToClassList(pass.Failed ? "failed" : pass.Left == 0 ? "passed" : "waiting");
            }
        }

        /// <summary>Those of the selected material's shader first.</summary>
        void DrawMessages(string shader)
        {
            static bool IsError(CompileMessages.Message message) => message.severity == "Error";
            // Nobody here can do anything about a warning in a package of Unity. An error there can come from the shader that uses it.
            static bool Concerns(CompileMessages.Message message) => IsError(message) || CompiledFiles.IsEditable(CompiledFiles.IsAsset(message.file) ? message.file : message.shader);
            var known = EditorSession.Messages.Known.Where(message => Concerns(message) && (!onlyThisShader || shader == null || message.shader == shader)).ToArray();
            var head = Add(body, new Toolbar());
            head.Add(Text("Messages", "title", "What Unity's shader compiler said"));
            head.Add(new ToolbarSpacer { flex = true });
            if (shader != null) head.Add(Filter("This Shader", null, onlyThisShader, on => onlyThisShader = on, "Only those of the selected material's shader"));
            head.Add(Filter(known.Count(IsError).ToString(), "console.erroricon.sml", !hideErrors, on => hideErrors = !on, "Errors"));
            head.Add(Filter(known.Count(message => !IsError(message)).ToString(), "console.warnicon.sml", !hideWarnings, on => hideWarnings = !on, "Warnings"));

            var shown = known.Where(message => !(IsError(message) ? hideErrors : hideWarnings)).OrderBy(message => message.shader != shader).ThenBy(message => !IsError(message)).ToArray();
            foreach (var message in shown.Take(MessageLimit)) body.Add(MessageRow(message, IsError(message)));
            if (shown.Length > MessageLimit) body.Add(Text($"{shown.Length - MessageLimit} more are in VS Code's Problems", "note"));
            if (shown.Length == 0) body.Add(Text(known.Length == 0 ? "None for what Unity has compiled so far" : "All are filtered out", "note"));
        }

        ToolbarToggle Filter(string text, string icon, bool on, Action<bool> set, string tooltip)
        {
            var toggle = new ToolbarToggle { text = text, value = on, tooltip = tooltip };
            // Before its text, as in the console.
            if (icon != null) toggle.Q(className: Toggle.inputUssClassName).Insert(0, new Image { image = Icon(icon) });
            toggle.RegisterValueChangedCallback(change =>
            {
                set(change.newValue);
                Draw();
            });
            return toggle;
        }

        static VisualElement MessageRow(CompileMessages.Message message, bool isError)
        {
            // One about the whole file has no line.
            var place = message.line > 0 ? $":{message.line}" : "";
            var row = new Button(() => ShaderOpener.Open(message.file, message.line, 1)) { tooltip = string.Join("\n", message.variants.Take(3).Prepend(message.file + place)) };
            row.RemoveFromClassList(Button.ussClassName);
            row.AddToClassList("message");
            row.Add(new Image { image = Icon(isError ? "console.erroricon.sml" : "console.warnicon.sml") });
            var texts = Add(row, Box("texts"));
            texts.Add(Text(message.message));
            texts.Add(Text(Path.GetFileName(message.file) + place, "dim"));
            row.SetEnabled(ShaderOpener.CanOpen(message.file));
            return row;
        }

        void DrawEnvironment()
        {
            var pipeline = GraphicsSettings.currentRenderPipeline;
            footer.Add(Text(QualitySettings.names[QualitySettings.GetQualityLevel()], "", "Quality level"));
            footer.Add(Text(pipeline ? pipeline.name : "Built-in", "", pipeline ? AssetDatabase.GetAssetPath(pipeline) : "Render pipeline"));
            footer.Add(Text(SystemInfo.graphicsDeviceType.ToString(), "", "Graphics API of the editor"));
            footer.Add(Text(PlayerSettings.colorSpace.ToString(), "", "Color space"));
        }

        void DrawEmpty(string title, string about, VisualElement action = null)
        {
            var empty = Add(body, Box("empty"));
            empty.Add(new Image { image = Icon("Material Icon") });
            empty.Add(Text(title, "name"));
            empty.Add(Text(about, "dim"));
            if (action != null) empty.Add(action);
        }

        static Image Preview(Material material)
        {
            var image = new Image { tooltip = "Show it in the project" };
            image.AddToClassList("preview");
            image.AddManipulator(new Clickable(() => EditorGUIUtility.PingObject(material)));
            // Unity draws it in the background and gives none until then.
            bool Drawn()
            {
                var preview = AssetPreview.GetAssetPreview(material);
                image.image = preview ? preview : Icon("Material Icon");
                return preview;
            }
            if (!Drawn()) image.schedule.Execute(() => { }).Every(200).Until(Drawn);
            return image;
        }

        /// <summary>The one of the editor's theme.</summary>
        static Texture Icon(string name) => EditorGUIUtility.IconContent(name).image;

        static T Add<T>(VisualElement parent, T child) where T : VisualElement
        {
            parent.Add(child);
            return child;
        }

        static VisualElement Box(string style)
        {
            var box = new VisualElement();
            box.AddToClassList(style);
            return box;
        }

        static Label Text(string text, string style = "", string tooltip = "")
        {
            var label = new Label(text) { tooltip = tooltip, enableRichText = false };
            if (style != "") label.AddToClassList(style);
            return label;
        }
    }
}
