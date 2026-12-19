#include "NPCController.h"
#include <cmath>

namespace CyberSkate
{
NPCController::NPCController()
{
    position = Vector3(0, 0, 0);
    heading = Vector3(1, 0, 0);
    threat = Vector3(0, 0, 0);
    data.name = "Civilian";
    data.type = NPCType{};
    data.walkSpeed = 1.2f;
    data.reactionRadius = 6.0f;
}

void NPCController::Update(float dt)
{
    lastDt = dt;
    if (reactTimer > 0.0f)
    {
        reactTimer -= dt;
        Vector3 away = position - threat;
        float len = away.Length();
        away = len > 0.001f ? away / len : Vector3(1, 0, 0);
        position += away * (3.5f * dt);
        return;
    }
    Wander();
}

void NPCController::Wander()
{
    // Walk a 6 m box; navmesh pathing is a later Engine task.
    position += heading * (data.walkSpeed * lastDt);
    if (std::fabs(position.x) > 6.0f)
        heading.x = -heading.x;
    if (std::fabs(position.z) > 6.0f)
        heading.z = -heading.z;
}

void NPCController::ReactToPlayer()
{
    // Civilian: move away. Skater: watch tricks. Rival: challenge. Police: chase.
    reactTimer = 2.5f;
}

void NPCController::ReactToPlayer(Vector3 playerPos, float playerSpeed)
{
    threat = playerPos;
    if (playerSpeed > 9.0f && Distance(position, playerPos) < data.reactionRadius)
        ReactToPlayer();
}

bool NPCController::IsReacting() const
{
    return reactTimer > 0.0f;
}

Vector3 NPCController::GetPosition()
{
    return position;
}
} // namespace CyberSkate
