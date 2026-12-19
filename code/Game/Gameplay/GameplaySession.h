#pragma once
// GameplaySession: one object that runs every gameplay rule system for a district.
// Hosts (C++ Game / WebDemo sim) own the rider physics, report tricks and the
// rider snapshot each frame, and react to bail/respawn requests + events.
#include "BalanceMeter.h"
#include "ComboEngine.h"
#include "DistrictContent.h"
#include "GameplayEvents.h"
#include "GameplayTypes.h"
#include "GraffitiSystem.h"
#include "MissionSystem.h"
#include "PedestrianSystem.h"
#include "PoliceSystem.h"
#include "RivalSystem.h"
#include "FactionSystem.h"
#include "TrickCatalog.h"
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
struct HudState
{
    long score = 0;
    long comboPot = 0;
    int multiplier = 1;
    double comboTimer = 0.0;
    std::string comboLine;
    double balance = 0.0; // -1..1 (manual or grind), 0 when not balancing
    bool balancing = false;
    double paint = 100.0;
    double sprayProgress = 0.0;
    std::string sprayTarget;
    int heat = 0;
    long rep = 0;
    std::string repTier;
    long money = 0;
    std::string mission;
    double missionTime = 0.0;
    std::string district;
    double territory = 0.0;
    // rival faction squad challenge (§2E); empty faction when none is active
    std::string rivalFaction;
    std::string rivalChallenge;
    double rivalProgress = 0.0;
    double rivalTarget = 0.0;
    double rivalTime = 0.0;
};

class GameplaySession
{
  public:
    explicit GameplaySession(uint32_t seed = 1337u);
    void EnterDistrict(const std::string& district);
    bool StartMission(const std::string& id);
    long AddTrick(const std::string& name, int base, double difficulty);
    long AddTrickById(const std::string& id);
    LandingResult Land(const std::string& pendingName, int pendingBase, double spinDegrees,
                       bool popped, double speed);
    void Bail(const std::string& reason);
    void Update(double dt, const RiderSnapshot& rider, const GameplayInput& input);
    bool ConsumeBailRequest();
    bool ConsumeRespawnRequest();
    std::vector<GameplayEvent> DrainEvents();
    HudState Hud() const;
    long Money() const;
    long Rep() const { return graffiti.rep; }

    EventLog log;
    GameplayRandom rng;
    ComboEngine combo;
    BalanceMeter manualBalance;
    BalanceMeter grindBalance;
    GraffitiSystem graffiti;
    PoliceSystem police;
    PedestrianSystem peds;
    RivalSystem rivals;
    FactionSystem factions;
    MissionSystem missions;
    std::string district;
    RiderMode prevMode = RiderMode::Ground;
    GVec lastPos;
    RiderSnapshot lastRider;
    double modeTime = 0.0;
    long missionMoney = 0;
    long factionMoney = 0;
    long missionStyle = 0;
    long fines = 0;
    std::vector<std::string> unlocks;
    bool modeBailed = false;
    bool bailRequested = false;
    bool respawnRequested = false;
    size_t processed = 0;

  private:
    void HandleTransitions(const RiderSnapshot& rider, const GameplayInput& input);
    void ProcessEvents(const RiderSnapshot& rider);
    void Settle(const RiderSnapshot& rider);
};
} // namespace Gameplay
} // namespace CyberSkate
