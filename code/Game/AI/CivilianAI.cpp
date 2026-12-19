#include "CivilianAI.h"
#include <cmath>

namespace CyberSkate
{
CivilianAI::CivilianAI()
    : wanderSpeed(1.4f), panicSpeed(4.0f), position(0, 0, 0), heading(1, 0, 0), panicTimer(0.0f),
      dt(0.016f), threat(0, 0, 0)
{
}

void CivilianAI::Wander()
{
    position += heading * (wanderSpeed * dt);
    // turn back at the edge of a 6 m wander box
    if (std::fabs(position.x) > 6.0f)
        heading.x = -heading.x;
    if (std::fabs(position.z) > 6.0f)
        heading.z = -heading.z;
}

void CivilianAI::Panic()
{
    panicTimer = 2.5f;
}

void CivilianAI::AvoidPlayer()
{
    Vector3 away = position - threat;
    float len = away.Length();
    if (len < 0.001f)
        away = Vector3(1, 0, 0);
    else
        away = away / len;
    position += away * (panicSpeed * dt);
}

void CivilianAI::Update(float frameDt, Vector3 playerPos, float playerSpeed)
{
    dt = frameDt;
    threat = playerPos;
    if (playerSpeed > 9.0f && Distance(position, playerPos) < 6.0f && panicTimer <= 0.0f)
        Panic();
    if (panicTimer > 0.0f)
    {
        panicTimer -= dt;
        AvoidPlayer();
        return;
    }
    Wander();
}

bool CivilianAI::IsPanicking() const
{
    return panicTimer > 0.0f;
}

Vector3 CivilianAI::GetPosition() const
{
    return position;
}

void CivilianAI::SetPosition(Vector3 p)
{
    position = p;
}
} // namespace CyberSkate
