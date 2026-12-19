#pragma once
#include "InputState.h"
#include "Player.h"

namespace CyberSkate
{
class PlayerController
{
  public:
    PlayerController();
    void Bind(Player& player);
    void Update(float dt);
    void Jump();
    void Push();
    void Brake();
    void StartGrind();
    void EndGrind();
    void StartWallRide();
    void EndWallRide();
    void Crash();
    void SetSteer(float steer);
    InputState ConsumeInput();
    PlayerState GetState() const;

  private:
    Player* player;
    InputState input;
};
} // namespace CyberSkate
