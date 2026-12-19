#include "PlayerInputController.h"

namespace CyberSkate
{
PlayerInputController::PlayerInputController()
{
    input = nullptr;
}

void PlayerInputController::Bind(InputManager* manager)
{
    input = manager;
}

void PlayerInputController::Update()
{
    state = InputState();
    if (!input)
        return;
    float x = input->GetAxis(InputAxis::MoveX);
    float y = input->GetAxis(InputAxis::MoveY);
    state.steer = x;
    state.push = y > 0.2f;
    state.brake = y < -0.5f;
    state.jump = input->Pressed(InputButton::Jump);
    state.trick = input->Pressed(InputButton::Trick);
    bool grind = input->Held(InputButton::Grind);
    state.grind = grind;
    state.manual = grind && !state.jump;
    state.endGrind = input->Pressed(InputButton::Jump);
    state.endWallRide = state.endGrind;
    state.spray = input->Held(InputButton::Spray);
}

const InputState& PlayerInputController::GetState() const
{
    return state;
}
} // namespace CyberSkate
