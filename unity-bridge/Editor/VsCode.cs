using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>Finds VS Code on this computer and starts it.</summary>
    internal static class VsCode
    {
        static readonly string[] ExecutableNames =
        {
            "code", "code.exe", "code - insiders.exe", "code-insiders", "visual studio code.app", "visual studio code - insiders.app",
        };

        /// <summary>The executable to start, or null: the user's choice, even if it is gone, before one that is found.</summary>
        public static string Find()
        {
            var chosen = BridgeSettings.VsCodePath;
            if (chosen != "") return Exists(chosen) ? chosen : null;
            return Installations().FirstOrDefault();
        }

        public static IEnumerable<string> Installations() => Candidates().Where(Exists).Distinct();

        /// <summary>Whether a path is VS Code by the name of its executable. A folder on the way may have any name.</summary>
        public static bool Is(string path) =>
            !string.IsNullOrEmpty(path) && ExecutableNames.Contains(Path.GetFileName(path.TrimEnd('/', '\\')).ToLowerInvariant());

        /// <summary>Opens a file in the window of a project, or in a new one. Throws when VS Code does not start.</summary>
        public static void Open(string executable, string projectFolder, string file, int line, int column)
        {
            // A project with one workspace file is worked on in that workspace.
            var workspaces = Directory.GetFiles(projectFolder, "*.code-workspace");
            var target = workspaces.Length == 1 ? workspaces[0] : projectFolder;
            var start = new ProcessStartInfo { UseShellExecute = false, CreateNoWindow = true };
#if UNITY_EDITOR_OSX
            start.FileName = "/usr/bin/open";
            foreach (var argument in new[] { "-n", executable, "--args" }) start.ArgumentList.Add(argument);
#else
            start.FileName = executable;
#endif
            start.ArgumentList.Add(target);
            if (file != null)
                foreach (var argument in new[] { "-g", $"{file}:{Math.Max(1, line)}:{Math.Max(1, column)}" }) start.ArgumentList.Add(argument);
            // Unity has it when a terminal of VS Code started Unity, and VS Code would run as plain Node.
            start.Environment.Remove("ELECTRON_RUN_AS_NODE");
            using (Process.Start(start)) { }
        }

        // On macOS an application is a folder.
        static bool Exists(string path) => File.Exists(path) || Directory.Exists(path) && path.EndsWith(".app", StringComparison.OrdinalIgnoreCase);

        static IEnumerable<string> Candidates()
        {
#if UNITY_EDITOR_WIN
            var folders = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs"),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            };
            foreach (var (folder, name) in new[] { ("Microsoft VS Code", "Code.exe"), ("Microsoft VS Code Insiders", "Code - Insiders.exe") })
            {
                foreach (var parent in folders) yield return Path.Combine(parent, folder, name);
                // The installer registers the program here, also when the user chose another folder.
                var registered = RegisteredProgram(name);
                if (registered != null) yield return registered;
            }
#elif UNITY_EDITOR_OSX
            var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            foreach (var name in new[] { "Visual Studio Code.app", "Visual Studio Code - Insiders.app" })
            {
                yield return "/Applications/" + name;
                yield return Path.Combine(home, "Applications", name);
            }
#else
            foreach (var name in new[] { "code", "code-insiders" })
                foreach (var folder in new[] { "/usr/bin", "/bin", "/usr/local/bin", "/snap/bin" })
                    yield return folder + "/" + name;
#endif
        }

#if UNITY_EDITOR_WIN
        static string RegisteredProgram(string name)
        {
            try
            {
                using var key = Microsoft.Win32.Registry.ClassesRoot.OpenSubKey($@"Applications\{name}\shell\open\command");
                // "C:\...\Code.exe" "%1"
                var command = key?.GetValue(null) as string;
                return command != null && command.StartsWith("\"") ? command.Split('"')[1] : null;
            }
            catch (Exception error) when (error is System.Security.SecurityException || error is UnauthorizedAccessException || error is IOException)
            {
                return null;
            }
        }
#endif
    }
}
