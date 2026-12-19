
#pragma once   #include "EquipmentType.h"   #include <string>     namespace CyberSkate {     struct EquipmentData {       std::string name;         EquipmentType type;         float speedBonus;         float trickBonus;         bool unlocked;     };     }  
