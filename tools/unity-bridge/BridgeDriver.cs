// Runs steps in a Unity project from outside: unity-session.mjs writes a step's
// name and argument to Driver/request.json, and this calls the static method
// of BridgeSteps with that name and answers in Driver/response.json. A step
// returns a string, or an enumerator that is advanced once per editor update
// and whose last value is the answer.

using System;
using System.Collections;
using System.IO;
using System.Reflection;
using UnityEditor;
using UnityEngine;

public static class BridgeDriver
{
    [Serializable] class Request { public int id; public string step; public string argument; }
    [Serializable] class Response { public int id; public string result; public string error; }

    static Request request;
    static IEnumerator running;

    [InitializeOnLoadMethod]
    static void Start()
    {
        Directory.CreateDirectory("Driver");
        File.WriteAllText("Driver/loaded.txt", Guid.NewGuid().ToString());
        EditorApplication.update += Update;
    }

    static void Update()
    {
        try
        {
            if (running == null)
            {
                if (!File.Exists("Driver/request.json")) return;
                request = JsonUtility.FromJson<Request>(File.ReadAllText("Driver/request.json"));
                File.Delete("Driver/request.json");
                var step = typeof(BridgeSteps).GetMethod(request.step, BindingFlags.Static | BindingFlags.Public);
                if (step == null) throw new MissingMethodException(request.step);
                var result = step.Invoke(null, step.GetParameters().Length == 0 ? null : new object[] { request.argument });
                if (result is IEnumerator steps) running = steps;
                else Answer(result as string, null);
            }
            else if (!running.MoveNext())
            {
                var result = running.Current as string;
                running = null;
                Answer(result, null);
            }
        }
        catch (Exception error)
        {
            running = null;
            Answer(null, error.ToString());
        }
    }

    static void Answer(string result, string error)
    {
        File.WriteAllText("Driver/response.tmp", JsonUtility.ToJson(new Response { id = request.id, result = result ?? "", error = error ?? "" }));
        File.Move("Driver/response.tmp", "Driver/response.json");
    }
}
