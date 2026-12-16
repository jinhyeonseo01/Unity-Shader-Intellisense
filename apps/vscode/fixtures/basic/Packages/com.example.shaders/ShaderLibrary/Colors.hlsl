#ifndef EXAMPLE_COLORS_INCLUDED
#define EXAMPLE_COLORS_INCLUDED

float3 Grayscale(float3 color)
{
    return dot(color, float3(0.299, 0.587, 0.114)).xxx;
}

#endif
