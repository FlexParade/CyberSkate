#pragma once
#include "../../Game/Player/InputState.h"

namespace CyberSkate
{
class Renderer;

class Input
{
  public:
    Input();
    void Bind(Renderer* source);
    void Update();
    void UseScript(bool enabled);
    void SetState(const InputState& next);
    const InputState& State() const;
    bool QuitRequested() const;

  private:
    Renderer* renderer;
    InputState state;
    bool scripted;
    bool quit;
    bool autoTrickHeld;
    bool stanceHeld;
    bool gearHeld;
};
} // namespace CyberSkate
