#pragma once
#include "Input.h"
#include "Renderer.h"
#include "../Camera/FollowCamera.h"
#include "../Assets/ResourceManager.h"
#include "../../Game/World/ZoneManager.h"
#include "../../Game/Player/Player.h"
#include "../../Game/Physics/Physics.h"
#include "../../Game/World/PopulationManager.h"
#include "../../Game/Save/SaveManager.h"
#include "../../Game/Save/SaveData.h"
#include "../../Game/Animation/AnimationController.h"
#include "../../Game/Player/CharacterDatabase.h"
#include "../../Game/Tricks/TrickDatabase.h"
#include "../../Game/Tricks/LandingBonus.h"
#include "../../Game/Demo/StreetDemo.h"
#include "../../Game/GameManager.h"
#include "../../Game/UI/HUD.h"
#include "../../Game/Tricks/ComboSystem.h"
#include "../../Game/UI/MissionTracker.h"
#include "../../src/MissionManager.h"

namespace CyberSkate
{
class Application
{
  public:
    Application();
    void SetCheckMode(bool enabled);
    bool Initialize();
    void Update(float dt);
    void Run();
    void Shutdown();
    int Report() const;

  private:
    void Step(const InputState& input, float dt);
    void RenderFrame();
    void SetupMission();
    void CompleteNamed(const std::string& name);
    void RefreshTracker();
    void SaveProgress();
    bool VerifySave();
    void RunCheck();
    void SetupWorldProps();
    void StreamWorld(float dt);
    bool AllPassed() const;

  private:
    bool running;
    bool checkMode;
    bool checkWindow;
    bool checkSpawn;
    bool checkMove;
    bool checkJump;
    bool checkLand;
    bool checkSpeed;
    bool checkGrind;
    bool checkTrick;
    bool checkStreet;
    bool checkRails;
    bool checkRamp;
    bool checkMission;
    bool checkHud;
    bool checkSave;
    bool rewarded;
    Input input;
    ZoneManager world;
    Player player;
    Physics physics;
    PopulationManager ai;
    AnimationController animation;
    Renderer renderer;
    ResourceManager resources;
    SaveManager saves;
    SaveData save;
    StreetDemo demo;
    FollowCamera camera;
    HUD hud;
    ComboSystem combo;
    TrickDatabase tricks;
    LandingBonus landingBonus;
    CharacterDatabase characters;
    MissionTracker tracker;
    MissionManager missions;
    GameManager game;
    std::string lastHud;
    bool unitsRaised = false;
    bool alertRaised = false;
    Vector3 lastStreamFocus;
    bool streamPrimed = false;
};
} // namespace CyberSkate
