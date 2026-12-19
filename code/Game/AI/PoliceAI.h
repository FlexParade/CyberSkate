#pragma once

namespace CyberSkate
{
// Population-level police unit (visual / legacy). Heat, busted and escape rules
// are authoritative in Game/Gameplay/PoliceSystem.
class PoliceAI
{
  public:
    PoliceAI();
    void DetectPlayer();
    void DetectPlayer(float distance, float sightRange = 28.0f);
    void BeginChase();
    void EndChase();
    void IncreaseUnits();
    void IncreaseAlert();
    void Update(float dt);
    bool IsChasing() const;
    float GetChaseLevel() const;
    bool CanSeePlayer() const;

  private:
    bool chasing;
    float chaseLevel;
    bool seesPlayer;
    float lostTimer;
};
} // namespace CyberSkate
