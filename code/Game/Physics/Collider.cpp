#include "Collider.h"

namespace CyberSkate
{
Collider::Collider()
{
    position = Vector3(0, 0, 0);
    size = Vector3(1, 1, 1);
    type = ColliderType::Static;
}

void Collider::SetPosition(Vector3 newPosition)
{
    position = newPosition;
}

void Collider::SetSize(Vector3 newSize)
{
    size = newSize;
}

bool Collider::CheckCollision(Collider other)
{
    // Axis-aligned box test (position = centre, size = full extents).
    // Capsule / mesh collision is an Engine follow-up.
    float hx = (size.x + other.size.x) * 0.5f;
    float hy = (size.y + other.size.y) * 0.5f;
    float hz = (size.z + other.size.z) * 0.5f;
    Vector3 d = position - other.position;
    return (d.x < 0 ? -d.x : d.x) <= hx && (d.y < 0 ? -d.y : d.y) <= hy &&
           (d.z < 0 ? -d.z : d.z) <= hz;
}

ColliderType Collider::GetType()
{
    return type;
}
} // namespace CyberSkate
