#pragma once
#include "InputButton.h"
#include "InputAxis.h"

namespace CyberSkate
{
// Device-agnostic action map. Backends (keyboard via Renderer, gamepad, scripted
// tests) push state with SetButton/SetAxis once per frame, then call Update().
class InputManager
{
  public:
    static constexpr int ButtonCount = 7;
    static constexpr int AxisCount = 4;

    InputManager();
    void Update();
    bool Pressed(InputButton button);
    bool Held(InputButton button) const;
    float GetAxis(InputAxis axis);
    void SetButton(InputButton button, bool down);
    void SetAxis(InputAxis axis, float value);

  private:
    float moveX;
    float moveY;
    float axes[AxisCount];
    bool down[ButtonCount];
    bool previous[ButtonCount];
    bool pressed[ButtonCount];
};
} // namespace CyberSkate
