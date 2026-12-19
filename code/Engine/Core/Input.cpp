#include "Input.h"
#include "Renderer.h"

namespace CyberSkate
{
Input::Input()
{
    renderer = nullptr;
    scripted = false;
    quit = false;
    autoTrickHeld = false;
    stanceHeld = false;
    gearHeld = false;
}

void Input::Bind(Renderer* source)
{
    renderer = source;
}

void Input::UseScript(bool enabled)
{
    scripted = enabled;
}

void Input::SetState(const InputState& next)
{
    state = next;
}

const InputState& Input::State() const
{
    return state;
}

bool Input::QuitRequested() const
{
    return quit;
}

void Input::Update()
{
    if (scripted || !renderer)
        return;
    renderer->Pump();
    state = InputState();
    state.push = renderer->IsDown(Key::Forward);
    state.brake = renderer->IsDown(Key::Back);
    state.jump = renderer->IsDown(Key::Jump);
    state.trick = renderer->IsDown(Key::Trick);
    bool autoDown = renderer->IsDown(Key::AutoTrick);
    state.toggleAutoTrick = autoDown && !autoTrickHeld;
    autoTrickHeld = autoDown;
    state.grind = renderer->IsDown(Key::Grind);
    state.spray = renderer->IsDown(Key::Spray);
    bool stanceDown = renderer->IsDown(Key::Stance);
    state.toggleStance = stanceDown && !stanceHeld;
    stanceHeld = stanceDown;
    bool gearDown = renderer->IsDown(Key::Gear);
    state.toggleGear = gearDown && !gearHeld;
    gearHeld = gearDown;
    if (renderer->IsDown(Key::Left))
        state.steer = -1.0f;
    if (renderer->IsDown(Key::Right))
        state.steer = 1.0f;
    quit = renderer->IsDown(Key::Quit) || renderer->WantsClose();
}
} // namespace CyberSkate
