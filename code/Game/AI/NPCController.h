#pragma once
#include "NPCData.h"
#include "../../Engine/Math/Vector3.h"

namespace CyberSkate
{
class NPCController
{
  public:
    NPCController();
    void Update(float dt);
    void Wander();
    void ReactToPlayer();
    Vector3 GetPosition();
    void ReactToPlayer(Vector3 playerPos, float playerSpeed);
    bool IsReacting() const;

  private:
    Vector3 position;
    NPCData data;
    Vector3 heading;
    Vector3 threat;
    float reactTimer = 0.0f;
    float lastDt = 0.016f;
};
} // namespace CyberSkate
