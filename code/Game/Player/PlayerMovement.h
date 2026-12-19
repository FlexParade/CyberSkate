#pragma once
#include "../../Engine/Math/Vector3.h"

namespace CyberSkate
{
class PlayerMovement
{
  public:
    PlayerMovement();
    void Update(float dt);
    void Move(Vector3 direction);
    void Jump();
    Vector3 GetPosition() const;
    float GetSpeed() const;

  private:
    Vector3 position;
    Vector3 velocity;
    float speed;
    float jumpForce;
    bool grounded;
};
} // namespace CyberSkate
