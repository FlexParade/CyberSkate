
#pragma once   #include "CollisionType.h"   #include "../Math/Vector3.h"     namespace CyberSkate {     struct CollisionData {       bool hit = false;         CollisionType type =         CollisionType::None;         Vector3 position;         Vector3 normal;         float distance = 0.0f;     };     }  
