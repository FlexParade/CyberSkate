#include "PlayerController.h"

namespace CyberSkate
{
PlayerController::PlayerController()
{
    player = nullptr;
}

void PlayerController::Bind(Player& target)
{
    player = &target;
}

void PlayerController::Update(float dt)
{
    (void)dt;
}

void PlayerController::Jump()
{
    input.jump = true;
}

void PlayerController::Push()
{
    input.push = true;
}

void PlayerController::Brake()
{
    input.brake = true;
}

void PlayerController::StartGrind()
{
    input.grind = true;
}

void PlayerController::EndGrind()
{
    input.endGrind = true;
    input.grind = false;
}

void PlayerController::StartWallRide()
{
    input.wallRide = true;
}

void PlayerController::EndWallRide()
{
    input.endWallRide = true;
    input.wallRide = false;
}

void PlayerController::Crash()
{
    input.crash = true;
}

void PlayerController::SetSteer(float steer)
{
    input.steer = steer;
}

InputState PlayerController::ConsumeInput()
{
    InputState frame = input;
    input.jump = false;
    input.push = false;
    input.brake = false;
    input.endGrind = false;
    input.endWallRide = false;
    input.trick = false;
    input.boost = false;
    input.crash = false;
    return frame;
}

PlayerState PlayerController::GetState() const
{
    if (!player)
        return PlayerState::Idle;
    return player->GetState();
}
} // namespace CyberSkate
