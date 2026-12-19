#pragma once
#include "AnimationState.h"
#include "AnimationClip.h"

namespace CyberSkate
{
// Rider animation state machine glue. Blend times follow docs/gameplay-specs.md
// (Rigging & Motion section); bone evaluation is done by the renderer/rig layer.
class AnimationController
{
  public:
    AnimationController();
    void Update(float dt);
    void SetState(AnimationState state);
    AnimationState GetState();
    AnimationState GetPreviousState() const;
    float GetBlend() const;      // 0 = previous pose, 1 = current pose
    float GetStateTime() const;  // seconds in current state
    static float BlendTime(AnimationState from, AnimationState to);
    static const char* ClipName(AnimationState state);

  private:
    AnimationState currentState;
    AnimationState previousState = AnimationState::Idle;
    AnimationClip currentClip;
    float blend = 1.0f;
    float blendDuration = 0.0f;
    float stateTime = 0.0f;
};
} // namespace CyberSkate
