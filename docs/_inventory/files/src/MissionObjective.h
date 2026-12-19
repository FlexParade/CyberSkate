
#pragma once   #include <string>     namespace CyberSkate {     struct MissionObjective {       std::string description;         int requiredAmount = 1;         int currentAmount = 0;         bool completed = false;     };     }  
