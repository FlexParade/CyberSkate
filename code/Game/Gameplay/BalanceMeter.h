#pragma once
// Manual / grind balance. value in [-1, 1]; |value| >= 1 fails (bail).
// Instability grows with time on the line, steer pushes back.
#include "GameplayEvents.h"
#include <string>

namespace CyberSkate
{
namespace Gameplay
{
struct BalanceTuning
{
    double baseInstability = 0.6;
    double growth = 0.35;
    double control = 4.0;
    double damping = 1.5;
    double warnAt = 0.7;
};

BalanceTuning ManualBalanceTuning();
BalanceTuning GrindBalanceTuning();

class BalanceMeter
{
  public:
    void Start(const BalanceTuning& tuning, double nudge, const std::string& id);
    // returns true when balance is lost this frame
    bool Update(double dt, double steer, EventLog* log);
    void Stop() { active = false; }
    bool active = false;
    double value = 0.0;
    double velocity = 0.0;
    double time = 0.0;
    bool warned = false;
    std::string id;
    BalanceTuning tuning;
};
} // namespace Gameplay
} // namespace CyberSkate
