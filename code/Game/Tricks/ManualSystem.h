#pragma once
#include "../Gameplay/BalanceMeter.h"

namespace CyberSkate
{
// Manual balance wrapper around Gameplay::BalanceMeter (same tuning as WebDemo).
class ManualSystem
{
  public:
    void StartManual();
    void Balance();                       // 60 Hz step, no input
    bool Balance(float dt, float steer);  // returns true when the manual is lost
    void EndManual();
    bool IsActive() const;
    float GetBalance() const;             // -1..1

  private:
    float balance = 0.0f;
    Gameplay::BalanceMeter meter;
};
} // namespace CyberSkate
