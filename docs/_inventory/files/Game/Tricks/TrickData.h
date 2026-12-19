
#pragma once   #include "TrickType.h"   #include <string>     namespace CyberSkate {     struct TrickData {       std::string name;         TrickType type;         int baseScore;         float difficulty;         bool unlocked;     };     }  
