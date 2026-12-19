#pragma once
#include "../../Engine/Input/InputManager.h"
#include "InputState.h"

namespace CyberSkate
{
// Maps device input (Engine InputManager) to the gameplay InputState.
// Layout (Engine/Input/ControllerLayout.txt): MoveX steer, MoveY push/brake,
// Jump = ollie, Trick = flip (Trick+Grind = grab), Grind held = grind/manual,
// Spray held = tag.
class PlayerInputController
{
  public:
    PlayerInputController();
    void Bind(InputManager* manager);
    void Update();
    const InputState& GetState() const;

  private:
    InputManager* input;
    InputState state;
};
} // namespace CyberSkate
