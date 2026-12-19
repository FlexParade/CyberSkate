#pragma once
#include "../World/ZoneManager.h"
#include "../Player/PlayerController.h"
#include "../AI/NPCController.h"
#include "../../src/MissionManager.h"
#include "../World/GraffitiManager.h"

namespace CyberSkate
{
class DemoScene
{
  public:
    DemoScene();
    void Load();
    void Update(float dt);
    void Unload();
    bool TagStarterWall();

  private:
    void SpawnPlayer();
    void CreateWorld();
    void SetupMission();
    void SetupGraffiti();

  private:
    ZoneManager world;
    PlayerController player;
    MissionManager missions;
    GraffitiManager graffiti;
};
} // namespace CyberSkate
