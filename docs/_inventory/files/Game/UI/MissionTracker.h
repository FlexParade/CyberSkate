
#pragma once   #include <string>   namespace CyberSkate {   class MissionTracker {   public:       MissionTracker();       void SetObjective(const std::string& objective);       void CompleteObjective();       const std::string& GetObjective() const;       bool IsComplete() const;   private:       std::string currentObjective;       bool completed;   };   }  
