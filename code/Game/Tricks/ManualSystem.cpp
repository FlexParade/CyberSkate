#include "ManualSystem.h"

namespace CyberSkate
{
void ManualSystem::StartManual()
{
    meter.Start(Gameplay::ManualBalanceTuning(), 0.05, "manual");
    balance = (float)meter.value;
}

void ManualSystem::Balance()
{
    Balance(1.0f / 60.0f, 0.0f);
}

bool ManualSystem::Balance(float dt, float steer)
{
    bool lost = meter.Update(dt, steer, nullptr);
    balance = (float)meter.value;
    return lost;
}

void ManualSystem::EndManual()
{
    meter.Stop();
    balance = 0.0f;
}

bool ManualSystem::IsActive() const
{
    return meter.active;
}

float ManualSystem::GetBalance() const
{
    return balance;
}
} // namespace CyberSkate
