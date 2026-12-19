#include "AnimationController.h"

namespace CyberSkate
{
AnimationController::AnimationController()
{
    currentState = AnimationState::Idle;
}

float AnimationController::BlendTime(AnimationState from, AnimationState to)
{
    if (to == AnimationState::Bail)
        return 0.06f; // snap into crash_tumble
    if (from == AnimationState::Bail)
        return 0.35f; // recover
    if (to == AnimationState::Land)
        return 0.08f; // locked landing compression (rigging-motion/blend-curves.ts)
    if (to == AnimationState::Grind)
        return 0.06f; // locked rail snap
    if (to == AnimationState::Jump)
        return 0.08f;
    if (to == AnimationState::Trick)
        return 0.10f;
    if (from == AnimationState::Grind || from == AnimationState::Trick)
        return 0.12f;
    if (to == AnimationState::Spray)
        return 0.20f;
    return 0.18f; // locomotion cross-fades
}

const char* AnimationController::ClipName(AnimationState state)
{
    switch (state)
    {
    case AnimationState::Idle: return "idle";
    case AnimationState::Walk: return "walk";
    case AnimationState::Run: return "push";
    case AnimationState::Skate: return "coast";
    case AnimationState::Jump: return "jump";
    case AnimationState::Fall: return "fall";
    case AnimationState::Land: return "land_soft";
    case AnimationState::Grind: return "grind_snap";
    case AnimationState::Trick: return "jump"; // + additive trick layer (TrickDef::clip)
    case AnimationState::Spray: return "spray";
    case AnimationState::Bail: return "crash_tumble";
    }
    return "idle";
}

void AnimationController::Update(float dt)
{
    stateTime += dt;
    if (blend < 1.0f)
    {
        blend = blendDuration > 0.0f ? blend + dt / blendDuration : 1.0f;
        if (blend > 1.0f)
            blend = 1.0f;
    }
}

void AnimationController::SetState(AnimationState state)
{
    if (state == currentState)
        return;
    previousState = currentState;
    blendDuration = BlendTime(currentState, state);
    blend = 0.0f;
    stateTime = 0.0f;
    currentState = state;
}

AnimationState AnimationController::GetState()
{
    return currentState;
}

AnimationState AnimationController::GetPreviousState() const
{
    return previousState;
}

float AnimationController::GetBlend() const
{
    return blend;
}

float AnimationController::GetStateTime() const
{
    return stateTime;
}
} // namespace CyberSkate
