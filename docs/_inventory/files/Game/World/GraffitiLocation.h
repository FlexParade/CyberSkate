
#pragma once   #include "../../Engine/Math/Vector3.h"   #include <string>     namespace CyberSkate {     struct GraffitiLocation {       std::string id;         Vector3 position;         bool claimed;         int territoryID;     };     }  
