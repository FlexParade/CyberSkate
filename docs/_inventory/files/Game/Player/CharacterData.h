
#pragma once   #include "CharacterStats.h"   #include <string>     namespace CyberSkate {     struct CharacterData {       std::string id;         std::string name;         std::string nickname;         CharacterStats stats;         bool unlocked;     };     }  
