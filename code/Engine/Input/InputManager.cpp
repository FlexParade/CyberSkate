#include "InputManager.h"

namespace CyberSkate
{
InputManager::InputManager()
{
    moveX = 0.0f;
    moveY = 0.0f;
    for (int i = 0; i < AxisCount; i++)
        axes[i] = 0.0f;
    for (int i = 0; i < ButtonCount; i++)
        down[i] = previous[i] = pressed[i] = false;
}

void InputManager::SetButton(InputButton button, bool isDown)
{
    int i = (int)button;
    if (i >= 0 && i < ButtonCount)
        down[i] = isDown;
}

void InputManager::SetAxis(InputAxis axis, float value)
{
    int i = (int)axis;
    if (value > 1.0f)
        value = 1.0f;
    if (value < -1.0f)
        value = -1.0f;
    if (i >= 0 && i < AxisCount)
        axes[i] = value;
}

void InputManager::Update()
{
    // Edge detection: Pressed() is true only on the frame a button goes down.
    for (int i = 0; i < ButtonCount; i++)
    {
        pressed[i] = down[i] && !previous[i];
        previous[i] = down[i];
    }
    moveX = axes[(int)InputAxis::MoveX];
    moveY = axes[(int)InputAxis::MoveY];
}

bool InputManager::Pressed(InputButton button)
{
    int i = (int)button;
    return i >= 0 && i < ButtonCount && pressed[i];
}

bool InputManager::Held(InputButton button) const
{
    int i = (int)button;
    return i >= 0 && i < ButtonCount && down[i];
}

float InputManager::GetAxis(InputAxis axis)
{
    switch (axis)
    {
    case InputAxis::MoveX:
        return moveX;
    case InputAxis::MoveY:
        return moveY;
    default:
        return axes[(int)axis];
    }
}
} // namespace CyberSkate
