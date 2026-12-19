
#pragma once   #include "GraffitiType.h"   #include <string>     namespace CyberSkate {     struct GraffitiData {       std::string id;         std::string name;         GraffitiType type;         int reputationReward;         bool unlocked;     };     }  
