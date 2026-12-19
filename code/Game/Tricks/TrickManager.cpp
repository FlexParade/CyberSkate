#include "TrickManager.h"

namespace CyberSkate
{
TrickManager::TrickManager()
{
    database.LoadTricks();
}

void TrickManager::Update()
{
    Update(1.0f / 60.0f);
}

void TrickManager::Update(float dt)
{
    if (hasActive)
        trickTime += dt;
}

void TrickManager::PerformTrick(TrickData trick)
{
    // Send to: Animation (clip from Gameplay::TrickTable), Score, Combo (host)
    active = trick;
    hasActive = true;
    trickTime = 0.0f;
    performed++;
}

bool TrickManager::HasActiveTrick() const
{
    return hasActive;
}

const TrickData& TrickManager::GetActiveTrick() const
{
    return active;
}

float TrickManager::GetTrickTime() const
{
    return trickTime;
}

int TrickManager::GetPerformedCount() const
{
    return performed;
}

void TrickManager::Land()
{
    hasActive = false;
    trickTime = 0.0f;
}
} // namespace CyberSkate
