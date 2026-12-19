#include "StarterMissions.h"

namespace CyberSkate
{
static MissionData MakeFirstMission()
{
    MissionData firstMission;
    firstMission.id = "FIRST_RUN";
    firstMission.title = "First Run";
    firstMission.description = "Learn the city and prove your style.";
    firstMission.type = MissionType::Story;
    firstMission.objectives.push_back({"Perform 5 tricks", 5, 0, false});
    firstMission.reward.money = 500;
    return firstMission;
}

static MissionData MakeDowntownRace()
{
    MissionData race;
    race.id = "RACE_DOWNTOWN";
    race.title = "Downtown Run";
    race.type = MissionType::Race;
    race.objectives.push_back({"Reach the finish line", 1, 0, false});
    return race;
}

MissionData MakeNeonDistrictMission()
{
    MissionData mission;
    mission.id = "WELCOME_NEON";
    mission.title = "Welcome To Neon District";
    mission.description = "Move forward, jump the ramp, grind the rail, and spray the wall.";
    mission.type = MissionType::Story;
    mission.state = MissionState::Available;
    mission.objectives.push_back({"Move forward", 1, 0, false});
    mission.objectives.push_back({"Jump the ramp", 1, 0, false});
    mission.objectives.push_back({"Grind the rail", 1, 0, false});
    mission.objectives.push_back({"Spray the wall", 1, 0, false});
    mission.reward.stylePoints = 500;
    return mission;
}

MissionData MakeTakeBackTheBlock()
{
    MissionData mission;
    mission.id = "TAKE_BACK_THE_BLOCK";
    mission.title = "Take Back The Block";
    mission.description = "Tag the block, beat the rival score, and escape the police.";
    mission.type = MissionType::Graffiti;
    mission.state = MissionState::Locked;
    mission.objectives.push_back({"Tag 5 Locations", 5, 0, false});
    mission.objectives.push_back({"Beat Rival Score", 1, 0, false});
    mission.objectives.push_back({"Escape Police", 1, 0, false});
    mission.reward.reputation = 1000;
    mission.reward.unlockItem = "New Graffiti Style";
    return mission;
}

void RegisterStarterMissions(MissionManager& missions)
{
    missions.AddMission(MakeFirstMission());
    missions.AddMission(MakeDowntownRace());
    missions.AddMission(MakeNeonDistrictMission());
    missions.AddMission(MakeTakeBackTheBlock());
}
} // namespace CyberSkate
