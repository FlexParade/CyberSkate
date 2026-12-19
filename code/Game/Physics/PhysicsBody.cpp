#include "PhysicsBody.h"

namespace CyberSkate
{
PhysicsBody::PhysicsBody()
{
    velocity = Vector3(0, 0, 0);
    acceleration = Vector3(0, 0, 0);
    mass = 1.0f;
}

void PhysicsBody::Update(float dt)
{
    velocity += acceleration * dt;
    acceleration = Vector3(0, 0, 0);
}

void PhysicsBody::AddForce(Vector3 force)
{
    acceleration += force / mass;
}

void PhysicsBody::SetVelocity(Vector3 newVelocity)
{
    velocity = newVelocity;
}

Vector3 PhysicsBody::GetVelocity()
{
    return velocity;
}
} // namespace CyberSkate
