using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Unity.Scripting.LifecycleManagement;
using UnityEngine;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>What the extension asks for. Each operation uses the fields it needs.</summary>
    [Serializable]
    internal sealed class Request : Content
    {
        public string operation;
        /// <summary>An asset, and the object in it.</summary>
        public string guid, fileId;
        /// <summary>The path of an asset.</summary>
        public string asset;
        /// <summary>A pass of a shader by its places, a stage of it as Unity's ShaderType names it, and the keywords that are on.</summary>
        public int subShader, pass;
        /// <summary>The name the pass must have; empty for one without.</summary>
        public string passName;
        public string stage;
        public string[] keywords;
        /// <summary>What it is compiled for: a ShaderCompilerPlatform and a BuildTarget.</summary>
        public string platform, target;
    }

    [Serializable]
    internal class Result : Content
    {
        /// <summary>Why there is no answer, as the server knows it; empty when there is one.</summary>
        public string error = "";
    }

    /// <summary>
    /// The operations the extension can ask for: requests/&lt;id&gt;.json is
    /// answered in results/&lt;id&gt;.json, and whoever asked deletes the answer. A
    /// request waits as a file while Unity imports or compiles scripts, and is
    /// taken back by deleting it. Unity's own menu and window call the same
    /// operations.
    /// </summary>
    [NoAutoStaticsCleanup]
    internal static class Requests
    {
        const string Asked = BridgeFolder.Path + "/requests";
        const string Answered = BridgeFolder.Path + "/results";

        static readonly Dictionary<string, Func<Request, Result>> Operations = new()
        {
            ["select"] = Materials.Select,
            ["source"] = GeneratedSource.Read,
            ["compile"] = CompiledVariant.Compile,
            ["preprocess"] = PreprocessedVariant.Preprocess,
        };

        /// <summary>Those of an earlier run of the editor have nobody who waits.</summary>
        public static void Clear()
        {
            foreach (var folder in new[] { Asked, Answered })
                if (Directory.Exists(folder)) Directory.Delete(folder, true);
        }

        /// <summary>Answers the oldest request, whose names sort by time. Returns whether there was one.</summary>
        public static bool AnswerNext(string session)
        {
            // Whoever asks first makes the folder.
            if (!Directory.Exists(Asked)) return false;
            var file = Directory.GetFiles(Asked, "*.json").Min();
            if (file == null) return false;
            var request = Read(file);
            if (request?.format == BridgeFolder.Format && request.session == session)
            {
                var text = BridgeFolder.Text(Answer(request), session);
                // Nobody waits for one that was taken back meanwhile.
                if (File.Exists(file)) BridgeFolder.Write($"{Answered}/{Path.GetFileName(file)}", text);
            }
            File.Delete(file);
            return true;
        }

        /// <summary>Null for what is no request, which must not hold up the others.</summary>
        static Request Read(string file)
        {
            var text = File.ReadAllText(file);
            try
            {
                return JsonUtility.FromJson<Request>(text);
            }
            catch (ArgumentException)
            {
                return null;
            }
        }

        static Result Answer(Request request)
        {
            if (!Operations.TryGetValue(request.operation ?? "", out var operation)) return new Result { error = "unknown" };
            try
            {
                return operation(request);
            }
            catch (Exception error)
            {
                return new Result { error = error.Message };
            }
        }
    }
}
