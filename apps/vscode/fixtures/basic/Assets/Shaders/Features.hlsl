#ifndef FEATURES_INCLUDED
#define FEATURES_INCLUDED

#if defined(FEATURE_HALF)
#define FEATURE_REAL half
#else
#define FEATURE_REAL float
#endif

// Multiplies by the scale the pass defines.
FEATURE_REAL Scale(FEATURE_REAL value)
{
    return value * FEATURE_SCALE;
}

float3 Scale(float3 value)
{
    return value * FEATURE_SCALE;
}

#endif
