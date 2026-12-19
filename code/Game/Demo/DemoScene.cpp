#include "DemoScene.h"
#include "StarterMissions.h"
#include "../Player/PlayerSpawn.h"

namespace CyberSkate
{
DemoScene::DemoScene() {}

void DemoScene::Load()
{
    CreateWorld();
    SpawnPlayer();
    SetupMission();
    SetupGraffiti();
}

void DemoScene::Update(float dt)
{
    player.Update(dt);
    missions.Update(dt);
}

void DemoScene::Unload() {}

void DemoScene::SpawnPlayer()
{
    PlayerSpawn start;
    start.position = Vector3(0, 0, 0);
    start.rotation = 0.0f;
}

void DemoScene::CreateWorld()
{
    ZoneData downtown;
    downtown.id = "DEMO_DOWNTOWN";
    downtown.displayName = "Neon District";
    downtown.type = ZoneType::Downtown;
    world.AddZone(downtown);
    world.LoadZone("DEMO_DOWNTOWN");
}

void DemoScene::SetupMission()
{
    missions.AddMission(MakeNeonDistrictMission());
    MissionData* mission = missions.FindMission("WELCOME_NEON");
    if (mission)
    {
        mission->objectives.push_back({"TAG_WALL", 1, 0, false});
    }
    missions.StartMission("WELCOME_NEON");
}

void DemoScene::SetupGraffiti()
{
    GraffitiLocation wall;
    wall.id = "STARTER_WALL";
    wall.claimed = false;
    wall.territoryID = 0;
    graffiti.AddLocation(wall);
}

bool DemoScene::TagStarterWall()
{
    if (graffiti.Spray("STARTER_WALL"))
    {
        missions.CompleteObjective("TAG_WALL");
        return true;
    }
    return false;
}
} // namespace CyberSkate
