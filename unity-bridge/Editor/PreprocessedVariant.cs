using System;

namespace Clerin.ShaderIntelliSense
{
    /// <summary>What Unity's preprocessor makes of a stage of a pass.</summary>
    [Serializable]
    internal sealed class PreprocessedVariant : Result
    {
        /// <summary>Empty where Unity gives the code of all stages with the vertex stage.</summary>
        public string text;

        public static Result Preprocess(Request request)
        {
            var refusal = Variant.Find(request, out var variant);
            if (refusal != null) return new Result { error = refusal };
            var made = variant.Pass.PreprocessVariant(variant.Stage, variant.Keywords, variant.Platform, variant.Target, true);
            return new PreprocessedVariant { text = made.PreprocessedCode ?? "" };
        }
    }
}
