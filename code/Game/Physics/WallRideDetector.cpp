#include "WallRideDetector.h"

namespace CyberSkate
{
WallRideDetector::WallRideDetector()
{
    distance = 2.0f;
    hasWall = false;
}

void WallRideDetector::SetWall(Vector3 point)
{
    wallPoint = point;
    hasWall = true;
}

bool WallRideDetector::DetectWall(Vector3 position)
{
    if (!hasWall)
        return false;
    return Distance(position, wallPoint) <= distance;
}
} // namespace CyberSkate
