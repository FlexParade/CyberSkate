#pragma once
#include "../Math/Vector3.h"

namespace CyberSkate
{
class PhysicsBody
{
  public:
    PhysicsBody();
    void Update(float dt);
    void AddForce(Vector3 force);
    void SetVelocity(Vector3 velocity);
    Vector3 GetVelocity();
    Vector3 position;
    Vector3 velocity;
    float speed = 0.0f;

  private:
    Vector3 acceleration;
    float mass;
};
} // namespace CyberSkate
