#pragma once
#include "../../Engine/Math/Vector3.h"
#include "PlayerState.h"
#include "PlayerHealth.h"
#include "StaminaSystem.h"
#include "MovementState.h"
#include "InputState.h"
#include "../Physics/RiderPhysics.h"
#include <vector>

namespace CyberSkate
{
class Player
{
  public:
    Player();
    void Update(float dt, const InputState& input);
    void Update();
    void Spawn(Vector3 point);
    void SetRail(Vector3 start, Vector3 end);
    void SetRamp(Vector3 base, float length, float height);
    void TakeDamage(float amount);
    void RestoreHealth(float amount);
    void Crash();
    Vector3 GetPosition() const;
    PlayerState GetState() const;
    float GetHealth() const;
    float GetStamina() const;
    float GetSpeed() const;
    bool IsAlive() const;
    bool ConsumeLanded();
    bool ConsumeGrind();
    bool ConsumeWall();
    bool TaggedRestrictedArea();
    void MarkRestrictedTag();
    float LandingBalance() const;
    float LandingHeight() const;
    void ToggleAutoTricks();
    bool AutoTricks() const;
    float AutoTrickSpeed() const;
    void SetGrindLines(const std::vector<GrindLine>& lines);
    void SetRamps(const std::vector<RideRamp>& ramps);
    void SetBounds(float halfWidth, float farZ);
    void ToggleGear();
    void ToggleStance();
    bool UsingBlades() const;
    bool SwitchStance() const;

  private:
    void SyncState();
    Vector3 position;
    PhysicsBody physics;
    RiderPhysics riderPhysics;
    MovementState movementState;
    PlayerState state;
    PlayerHealth health;
    StaminaSystem stamina;
    bool alive;
    bool landed;
    bool grindStarted;
    bool wallStarted;
    bool taggedRestricted;
    float landingBalance;
    float landingHeight;
    bool autoTricks;
    float autoTrickSpeed;
};
} // namespace CyberSkate
