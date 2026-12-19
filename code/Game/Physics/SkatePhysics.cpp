#include "SkatePhysics.h"

namespace CyberSkate
{
SkatePhysics::SkatePhysics()
{
    speed = 0.0f;
    acceleration = 8.0f;
    friction = 2.0f;
}

void SkatePhysics::Push()
{
    speed += acceleration;
}

void SkatePhysics::Brake()
{
    speed -= friction * 2;
}

void SkatePhysics::ApplyFriction()
{
    speed -= friction;
    if (speed < 0)
        speed = 0;
}

float SkatePhysics::GetSpeed()
{
    return speed;
}
} // namespace CyberSkate
