using System;
using Unity.Scripting.LifecycleManagement;
using UnityEditor;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>
    /// Tells the extension what only the running editor knows, and answers what
    /// it asks for (Requests). Files carry both: they need no port, and they
    /// stay while scripts are compiled.
    /// What the package keeps in static fields is about the editor, so entering
    /// Play Mode clears none of it.
    /// </summary>
    [NoAutoStaticsCleanup]
    internal static class EditorSession
    {
        const double Interval = 0.1;
        const string SessionKey = "Clerin.ShaderIntelliSense.Session";
        const string LastSentKey = "Clerin.ShaderIntelliSense.LastSent";
        const string LastFailureKey = "Clerin.ShaderIntelliSense.LastSendFailure";

        public static readonly SelectedMaterials Selected = new();
        public static readonly CompileMessages Messages = new();
        static readonly StateFile[] Files = { new EditorState(), Messages, Selected, new ShaderNames(), new OpenedShader() };
        static double next;
        static bool sending = true;

        /// <summary>Kept until Unity quits.</summary>
        public static string LastSent => SessionState.GetString(LastSentKey, "");
        public static string LastFailure => SessionState.GetString(LastFailureKey, "");

        static string Id
        {
            get
            {
                var id = SessionState.GetString(SessionKey, "");
                if (id == "")
                {
                    SessionState.SetString(SessionKey, id = Guid.NewGuid().ToString("N"));
                    Requests.Clear();
                }
                return id;
            }
        }

        [InitializeOnLoadMethod]
        static void Start()
        {
            // Unity imports assets in processes that load this code too.
            if (AssetDatabase.IsAssetImportWorkerProcess()) return;
            EditorApplication.update += Update;
            // The user may be on the way to VS Code, and Unity updates less often in the background.
            EditorApplication.focusChanged += focused =>
            {
                if (!focused) Send(true);
            };
            EditorApplication.quitting += End;
        }

        /// <summary>Without its files the extension takes the editor for closed.</summary>
        static void End()
        {
            foreach (var file in Files) file.Delete();
            Requests.Clear();
        }

        static void Update()
        {
            if (EditorApplication.timeSinceStartup < next) return;
            next = EditorApplication.timeSinceStartup + Interval;
            Send(false);
        }

        static void Send(bool now)
        {
            // Asked each time: another Unity of this user can change it too.
            if (!BridgeSettings.SendState)
            {
                if (sending) End();
                sending = false;
                return;
            }
            sending = true;
            foreach (var file in Files) Try(file.GetType().Name, () =>
            {
                if (file.Update(Id, now)) SessionState.SetString(LastSentKey, DateTime.Now.ToString("T"));
            });
            Try(nameof(Requests), () =>
            {
                // One at a time, so that the editor goes on between them, and the next one at once.
                if (Requests.AnswerNext(Id)) next = 0;
            });
        }

        static void Try(string what, Action work)
        {
            try
            {
                work();
            }
            catch (Exception error)
            {
                // Not to the console: it would come again and again while the user works on something else.
                SessionState.SetString(LastFailureKey, $"{what}: {error}");
            }
        }
    }
}
