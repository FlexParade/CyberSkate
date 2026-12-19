#include "PoliceAI.h"

namespace CyberSkate
{
PoliceAI::PoliceAI()
{
    chasing = false;
    chaseLevel = 0.0f;
    seesPlayer = false;
    lostTimer = 0.0f;
}

void PoliceAI::DetectPlayer()
{
    seesPlayer = true;
    lostTimer = 0.0f;
    if (chaseLevel >= 1.0f)
        chasing = true;
}

void PoliceAI::DetectPlayer(float distance, float sightRange)
{
    if (distance <= sightRange)
        DetectPlayer();
    else
        seesPlayer = false;
}

void PoliceAI::BeginChase()
{
    chasing = true;
    if (chaseLevel < 1.0f)
        chaseLevel = 1.0f;
}

void PoliceAI::EndChase()
{
    chasing = false;
    chaseLevel = 0.0f;
    lostTimer = 0.0f;
}

void PoliceAI::IncreaseUnits()
{
    chaseLevel += 1.0f;
    if (chaseLevel > 5.0f)
        chaseLevel = 5.0f;
}

void PoliceAI::IncreaseAlert()
{
    chasing = true;
    chaseLevel += 1.0f;
    if (chaseLevel > 5.0f)
        chaseLevel = 5.0f;
}

void PoliceAI::Update(float dt)
{
    if (!chasing)
        return;
    if (seesPlayer)
        return;
    lostTimer += dt;
    chaseLevel -= 0.1f * dt;
    if (lostTimer >= 8.0f || chaseLevel <= 0.0f)
        EndChase();
}

bool PoliceAI::IsChasing() const
{
    return chasing;
}

float PoliceAI::GetChaseLevel() const
{
    return chaseLevel;
}

bool PoliceAI::CanSeePlayer() const
{
    return seesPlayer;
}
} // namespace CyberSkate
