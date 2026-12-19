
#pragma once   #include "../Math/Vector3.h"     namespace CyberSkate {     class WallRideDetector {   public:         WallRideDetector();         void SetWall(         Vector3 point     );         bool DetectWall(         Vector3 position     );       private:         Vector3 wallPoint;         bool hasWall;         float distance;     };     }  
