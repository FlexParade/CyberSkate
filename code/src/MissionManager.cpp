#include "MissionManager.h"

namespace CyberSkate
{
MissionManager::MissionManager()
{
    activeMission = nullptr;
}

void MissionManager::AddMission(MissionData mission)
{
    missions.push_back(mission);
    // push_back may reallocate: re-resolve the active pointer by id
    if (!activeId.empty())
        activeMission = FindMission(activeId);
}

void MissionManager::StartMission(std::string id)
{
    for (auto& mission : missions)
    {
        if (mission.id == id)
        {
            mission.state = MissionState::Active;
            activeMission = &mission;
            activeId = mission.id;
            activeElapsed = 0.0f;
            return;
        }
    }
}

void MissionManager::CompleteObjective(std::string id, int objective)
{
    for (auto& mission : missions)
    {
        if (mission.id == id)
        {
            if (objective < 0 || objective >= (int)mission.objectives.size())
            {
                return;
            }
            mission.objectives[objective].currentAmount = mission.objectives[objective].requiredAmount;
            mission.objectives[objective].completed = true;
        }
    }
}

void MissionManager::CompleteObjective(std::string name)
{
    if (!activeMission)
        return;
    for (int i = 0; i < (int)activeMission->objectives.size(); i++)
    {
        if (activeMission->objectives[i].description == name)
        {
            CompleteObjective(activeMission->id, i);
            return;
        }
    }
}

void MissionManager::CompleteMission(std::string id)
{
    for (auto& mission : missions)
    {
        if (mission.id == id)
        {
            mission.state = MissionState::Completed;
        }
    }
}

MissionData* MissionManager::GetActiveMission()
{
    return activeMission;
}

const MissionData* MissionManager::GetActiveMission() const
{
    return activeMission;
}

MissionData* MissionManager::FindMission(const std::string& id)
{
    for (auto& mission : missions)
    {
        if (mission.id == id)
            return &mission;
    }
    return nullptr;
}

void MissionManager::Update(float dt)
{
    if (!activeMission)
        return;
    if (activeMission->state != MissionState::Active)
        return;
    // Completion + rewards are decided by the host (Game::FinishMission /
    // Application) so rewards are never skipped; Update only tracks time.
    activeElapsed += dt;
}

float MissionManager::GetActiveElapsed() const
{
    return activeElapsed;
}
} // namespace CyberSkate
