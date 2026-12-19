#pragma once
#include "MissionData.h"
#include <vector>

namespace CyberSkate
{
class MissionManager
{
  public:
    MissionManager();
    void AddMission(MissionData mission);
    void StartMission(std::string id);
    void CompleteObjective(std::string id, int objective);
    void CompleteObjective(std::string name);
    void CompleteMission(std::string id);
    MissionData* GetActiveMission();
    const MissionData* GetActiveMission() const;
    MissionData* FindMission(const std::string& id);
    void Update(float dt);
    float GetActiveElapsed() const;

  private:
    std::vector<MissionData> missions;
    MissionData* activeMission;
    std::string activeId;
    float activeElapsed = 0.0f;
};
} // namespace CyberSkate
