#pragma once
#include "MissionType.h"
#include "MissionState.h"
#include "MissionReward.h"
#include "MissionObjective.h"
#include <string>
#include <vector>

namespace CyberSkate
{
struct MissionData
{
    std::string id;
    std::string title;
    std::string description;
    MissionType type;
    MissionState state = MissionState::Locked;
    std::vector<MissionObjective> objectives;
    MissionReward reward;
};
} // namespace CyberSkate
