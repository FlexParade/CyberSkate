#pragma once
#include "../../Engine/Math/Vector3.h"

namespace CyberSkate
{
// Lightweight civilian brain used by PopulationManager visuals.
// Authoritative pedestrian rules live in Game/Gameplay/PedestrianSystem.
class CivilianAI
{
  public:
    CivilianAI();
    void Wander();
    void Panic();
    void AvoidPlayer();
    void Update(float dt, Vector3 playerPos, float playerSpeed);
    bool IsPanicking() const;
    Vector3 GetPosition() const;
    void SetPosition(Vector3 p);

  private:
    float wanderSpeed;
    float panicSpeed;
    Vector3 position;
    Vector3 heading;
    float panicTimer;
    float dt;
    Vector3 threat;
};
} // namespace CyberSkate
