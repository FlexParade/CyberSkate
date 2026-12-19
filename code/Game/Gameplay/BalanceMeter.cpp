#include "BalanceMeter.h"
#include <cmath>

namespace CyberSkate
{
namespace Gameplay
{
BalanceTuning ManualBalanceTuning()
{
    BalanceTuning t;
    t.baseInstability = 0.6;
    t.growth = 0.35;
    t.control = 4.0;
    return t;
}

BalanceTuning GrindBalanceTuning()
{
    BalanceTuning t;
    t.baseInstability = 0.35;
    t.growth = 0.2;
    t.control = 3.5;
    return t;
}

void BalanceMeter::Start(const BalanceTuning& t, double nudge, const std::string& balanceId)
{
    tuning = t;
    active = true;
    value = nudge;
    velocity = 0.0;
    time = 0.0;
    warned = false;
    id = balanceId;
}

bool BalanceMeter::Update(double dt, double steer, EventLog* log)
{
    if (!active)
        return false;
    time += dt;
    double instability = tuning.baseInstability + tuning.growth * time;
    double dir = value >= 0.0 ? 1.0 : -1.0;
    velocity += (dir * instability - steer * tuning.control) * dt;
    double keep = 1.0 - tuning.damping * dt;
    if (keep < 0.0)
        keep = 0.0;
    velocity *= keep;
    value += velocity * dt;
    double mag = std::fabs(value);
    if (mag >= tuning.warnAt && !warned)
    {
        warned = true;
        if (log)
            log->Emit(Ev::BalanceWarn, id, value);
    }
    else if (mag < tuning.warnAt * 0.6)
    {
        warned = false;
    }
    if (mag >= 1.0)
    {
        active = false;
        return true;
    }
    return false;
}
} // namespace Gameplay
} // namespace CyberSkate
