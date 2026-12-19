#pragma once
#include "ColliderType.h"
#include "../../Engine/Math/Vector3.h"

namespace CyberSkate
{
class Collider
{
  public:
    Collider();
    void SetPosition(Vector3 position);
    void SetSize(Vector3 size);
    bool CheckCollision(Collider other);
    ColliderType GetType();
    void SetType(ColliderType newType) { type = newType; }
    Vector3 GetPosition() const { return position; }
    Vector3 GetSize() const { return size; }

  private:
    Vector3 position;
    Vector3 size;
    ColliderType type;
};
} // namespace CyberSkate
