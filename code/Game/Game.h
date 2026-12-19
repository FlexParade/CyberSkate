#pragma once
#include "Player/Player.h"
#include "Player/PlayerController.h"
#include "UI/HUD.h"
#include "UI/MissionTracker.h"
#include "UI/PauseMenu.h"
#include "UI/MainMenu.h"
#include "World/ZoneManager.h"
#include "World/GameplayStreaming.h"
#include "World/GraffitiManager.h"
#include "World/GraffitiReward.h"
#include "World/PopulationManager.h"
#include "Save/SaveManager.h"
#include "Save/AutoSaveSystem.h"
#include "Tricks/ComboSystem.h"
#include "Tricks/TrickDatabase.h"
#include "Tricks/LandingBonus.h"
#include "Animation/AnimationController.h"
#include "Animation/AnimationMap.h"
#include "../Engine/Assets/ResourceManager.h"
#include "../src/MissionManager.h"
#include "Gameplay/GameplaySession.h"
#include <string>

namespace CyberSkate
{
class Game
{
  public:
    Game();
    void Update(float dt, const InputState& input);
    void StartGame();
    bool TagGraffiti(const std::string& id, int crewID);
    void OpenPause();
    void ClosePause();
    const Player& GetPlayer() const;
    PlayerController& GetControls();
    int GetScore();
    float GetMultiplier();
    std::string GetActiveMissionId() const;
    AnimationState GetAnimation();
    const SaveData& GetSave() const;
    int GetPedestrianCount() const;
    bool IsPlaying() const;
    Gameplay::GameplaySession& GetGameplay();
    const PopulationManager& GetPopulation() const { return population; }
    const GameplayStreaming& GetStreaming() const { return streaming; }
    const ZoneManager& GetZones() const { return zones; }
    const Gameplay::HudState& GetGameplayHud() const;
    const std::vector<Gameplay::GameplayEvent>& GetFrameEvents() const;

  private:
    void RegisterContent();
    void EnterZone(const std::string& id);
    void WriteSave();
    void PushHud(float dt);
    void SyncAnimation(const InputState& input);
    void ScoreTrick(const std::string& trickId, int bonus);
    void AdvanceTrickObjective();
    void FinishMission(const std::string& id);
    InputState MergeInput(const InputState& input);
    void UpdateGameplay(float dt, const InputState& input);
    void HandleGameplayEvent(const Gameplay::GameplayEvent& e);
    Gameplay::RiderMode CurrentRiderMode() const;
    Player player;
    PlayerController controls;
    HUD hud;
    MissionTracker tracker;
    PauseMenu pause;
    MainMenu menu;
    MissionManager missions;
    ZoneManager zones;
    GraffitiManager graffiti;
    PopulationManager population;
    GameplayStreaming streaming; // §2D cell colliders + district placements
    Vector3 lastStreamFocus;
    bool streamPrimed = false;
    SaveManager saves;
    AutoSaveSystem autosave;
    SaveData save;
    ComboSystem combo;
    TrickDatabase tricks;
    LandingBonus landingBonus;
    AnimationController animation;
    ResourceManager resources;
    int stylePoints;
    bool playing;
    bool unitsRaised = false;
    bool alertRaised = false;
    // gameplay core (Game/Gameplay) - parity with WebDemo/game/gameplay
    Gameplay::GameplaySession gameplay;
    Gameplay::HudState gameplayHud;
    std::vector<Gameplay::GameplayEvent> frameEvents;
    std::string pendingTrick;
    int pendingBase = 0;
    double airSpin = 0.0;
    bool wasTrick = false;
    bool popped = false;
    int legacyMoney = 0;
    int legacyRep = 0;
};
} // namespace CyberSkate
