#include "PlayerMovement.h"

namespace CyberSkate
{
PlayerMovement::PlayerMovement()
{
    position = Vector3(0, 0, 0);
    velocity = Vector3(0, 0, 0);
    speed = 0.0f;
    jumpForce = 8.0f;
    grounded = true;
}

void PlayerMovement::Update(float dt)
{
    velocity.y -= 9.8f * dt;
    position += velocity * dt;
    if (position.y <= 0)
    {
        position.y = 0;
        velocity.y = 0;
        grounded = true;
    }
}

void PlayerMovement::Move(Vector3 direction)
{
    position += direction * speed;
}

void PlayerMovement::Jump()
{
    if (!grounded)
        return;
    velocity.y = jumpForce;
    grounded = false;
}

Vector3 PlayerMovement::GetPosition() const
{
    return position;
}

float PlayerMovement::GetSpeed() const
{
    return speed;
}
} // namespace CyberSkate
