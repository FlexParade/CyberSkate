#pragma once
#include "../Player/PlayerState.h"
#include "AnimationState.h"

namespace CyberSkate
{
inline AnimationState ToAnimation(PlayerState state, float speed, bool pushing, bool braking)
{
    (void)pushing;
    (void)braking;
    switch (state)
    {
    case PlayerState::Idle:
        return AnimationState::Idle;
    case PlayerState::Walking:
        return AnimationState::Walk;
    case PlayerState::Running:
        return AnimationState::Run;
    case PlayerState::Skating:
        if (speed < 0.5f)
            return AnimationState::Idle;
        return AnimationState::Skate;
    case PlayerState::Jumping:
        return AnimationState::Jump;
    case PlayerState::Falling:
        return AnimationState::Fall;
    case PlayerState::Landing:
        return AnimationState::Land;
    case PlayerState::Grinding:
        return AnimationState::Grind;
    case PlayerState::WallRide:
        return AnimationState::WallRide;
    case PlayerState::Manual:
        return AnimationState::Manual;
    case PlayerState::Trick:
        return AnimationState::Trick;
    case PlayerState::Boost:
        return AnimationState::Run;
    case PlayerState::Knockdown:
        return AnimationState::Bail;
    }
    return AnimationState::Idle;
}
} // namespace CyberSkate
