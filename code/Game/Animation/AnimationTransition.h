#pragma once
#include "AnimationState.h"

namespace CyberSkate
{
struct AnimationTransition
{
    AnimationState from;
    AnimationState to;
    float blendTime = 0.2f;
};
} // namespace CyberSkate
