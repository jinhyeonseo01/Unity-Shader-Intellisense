using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Unity.Scripting.LifecycleManagement;
using UnityEditor;
using UnityEditor.PackageManager;
using UnityEditor.Rendering;
using PackageInfo = UnityEditor.PackageManager.PackageInfo;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>
    /// The asset a message of Unity's compiler is about. The compiler names a
    /// file of a package by its folder on disk, gives only what follows the last
    /// space of a path, and garbles or drops a path with other than ASCII letters.
    /// </summary>
    [NoAutoStaticsCleanup]
    internal static class CompiledFiles
    {
        static readonly Regex Include = new(@"^[ \t]*#[ \t]*include(?:_with_pragmas)?[ \t]+[""<]([^"">]+)["">]", RegexOptions.Multiline);
        static readonly Regex Quoted = new(@"'([A-Za-z_]\w*)'");

        static readonly Dictionary<string, string> Hashes = new();
        static readonly Dictionary<string, (string asset, string disk)[]> Read = new();
        static readonly Dictionary<(string shader, string file, int line, string message), string> Told = new();

        const string StartedKey = "Clerin.ShaderIntelliSense.Started";
        const string ReadKey = "Clerin.ShaderIntelliSense.Read:";

        /// <summary>Unity has read every file by the time it runs this code first.</summary>
        [InitializeOnLoadMethod]
        static void Start()
        {
            if (SessionState.GetString(StartedKey, "") == "") SessionState.SetString(StartedKey, DateTime.UtcNow.Ticks.ToString());
        }

        public static void Imported(IEnumerable<string> files)
        {
            // What is known of the files stays until then: the user can save a change that Unity has not compiled yet.
            foreach (var file in files)
            {
                Hashes.Remove(file);
                if (ShaderOpener.IsShaderSource(file) || ShaderOpener.IsShaderGraph(file)) SessionState.SetString(ReadKey + file, WrittenAt(OnDisk(file)).ToString());
            }
            Read.Clear();
            Told.Clear();
        }

        public static bool IsAsset(string path) => path.StartsWith("Assets/", StringComparison.Ordinal) || path.StartsWith("Packages/", StringComparison.Ordinal);

        /// <summary>Whether the user can change it: not so in a package that Unity manages.</summary>
        public static bool IsEditable(string asset) =>
            !asset.StartsWith("Packages/", StringComparison.Ordinal) || PackageInfo.FindForAssetPath(asset)?.source is PackageSource.Embedded or PackageSource.Local;

        /// <summary>The asset, or the name of a file that is none or cannot be told.</summary>
        public static string AssetOf(ShaderMessage message, string shader)
        {
            var key = (shader, message.file, message.line, message.message);
            return Told.TryGetValue(key, out var known) ? known : Told[key] = Find(message, shader);
        }

        static string Find(ShaderMessage message, string shader)
        {
            var file = message.file ?? "";
            // Messages about ShaderLab come from no compiler platform and name no file.
            if (file == "" && !Enum.IsDefined(typeof(ShaderCompilerPlatform), message.platform)) return shader;
            if (IsAsset(file) && AssetDatabase.AssetPathExists(file)) return file;
            foreach (var package in PackageInfo.GetAllRegisteredPackages())
            {
                var folder = Slashes(package.resolvedPath);
                for (var end = file.IndexOf('/'); end > 0; end = file.IndexOf('/', end + 1))
                    if (IsEndOf(folder, file.Substring(0, end))) return package.assetPath + file.Substring(end);
            }
            var files = FilesOf(shader);
            var ends = files.Where(candidate => IsEndOf(candidate.asset, file) || IsEndOf(candidate.disk, file)).ToArray();
            if (ends.Length == 1) return ends[0].asset;
            var name = file.Contains('/') ? file.Substring(file.LastIndexOf('/') + 1) : null;
            var garbled = files.Where(candidate => candidate.disk.Any(letter => letter > 127) && (name == null || Path.GetFileName(candidate.disk) == name)).ToArray();
            if (garbled.Length > 1) garbled = garbled.Where(candidate => Mentions(candidate.disk, message)).ToArray();
            return garbled.Length == 1 ? garbled[0].asset : name ?? file;
        }

        /// <summary>SHA-256 of the bytes that were compiled.</summary>
        public static string Hash(string asset)
        {
            if (Hashes.TryGetValue(asset, out var known)) return known;
            var disk = OnDisk(asset);
            if (!File.Exists(disk)) return "";
            using var sha = SHA256.Create();
            return Hashes[asset] = BitConverter.ToString(sha.ComputeHash(File.ReadAllBytes(disk))).Replace("-", "").ToLowerInvariant();
        }

        static long WrittenAt(string disk) => File.GetLastWriteTimeUtc(disk).Ticks;

        /// <summary>
        /// Whether Unity has read these files as they are now. It compiles what it
        /// read when it last imported them, and does that when its window is used.
        /// </summary>
        public static bool AreRead(IEnumerable<(string asset, string disk)> files) => files.All(file =>
            long.TryParse(SessionState.GetString(ReadKey + file.asset, ""), out var read) ? WrittenAt(file.disk) == read
                : WrittenAt(file.disk) <= long.Parse(SessionState.GetString(StartedKey, "0")));

        static bool IsEndOf(string path, string end) => end != "" && (path.Equals(end, StringComparison.OrdinalIgnoreCase) || path.EndsWith(" " + end, StringComparison.OrdinalIgnoreCase));

        static bool Mentions(string disk, ShaderMessage message)
        {
            var name = Quoted.Match(message.message).Groups[1].Value;
            var line = File.ReadLines(disk).ElementAtOrDefault(message.line - 1);
            return name != "" && line != null && Regex.IsMatch(line, $@"\b{name}\b");
        }

        /// <summary>The shader and what it includes, under any condition.</summary>
        static (string asset, string disk)[] FilesOf(string shader) =>
            Read.TryGetValue(shader, out var known) ? known : Read[shader] = FilesOf(shader, null);

        /// <summary>`code`: what Unity compiles of the shader, which is not in the file of a graph; null for its file.</summary>
        public static (string asset, string disk)[] FilesOf(string shader, string code)
        {
            var files = new List<(string asset, string disk)>();
            var seen = new HashSet<string> { shader };
            var next = new Queue<string>(seen);
            while (next.Count > 0)
            {
                var asset = next.Dequeue();
                var disk = OnDisk(asset);
                if (!File.Exists(disk)) continue;
                files.Add((asset, disk));
                foreach (Match include in Include.Matches(asset == shader && code != null ? code : File.ReadAllText(disk)))
                {
                    var path = include.Groups[1].Value;
                    if (!IsAsset(path)) path = Combined(asset, path);
                    if (seen.Add(path)) next.Enqueue(path);
                }
            }
            return files.ToArray();
        }

        static string Combined(string asset, string relative)
        {
            var parts = asset.Split('/').SkipLast(1).ToList();
            foreach (var part in relative.Split('/', '\\'))
            {
                if (part == ".." && parts.Count > 0) parts.RemoveAt(parts.Count - 1);
                else if (part != ".") parts.Add(part);
            }
            return string.Join("/", parts);
        }

        public static string OnDisk(string asset)
        {
            var package = asset.StartsWith("Packages/", StringComparison.Ordinal) ? PackageInfo.FindForAssetPath(asset) : null;
            return Slashes(package == null ? Path.GetFullPath(asset) : package.resolvedPath + asset.Substring(package.assetPath.Length));
        }

        static string Slashes(string path) => path.Replace('\\', '/');
    }
}
