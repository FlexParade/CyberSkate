#pragma once
// Gameplay event bus. Event type strings are the contract with the HUD (Art/UI),
// audio (SFX/music) and animation (Rigging & Motion) pods. Keep in sync with
// WebDemo/game/gameplay/events.ts and docs/gameplay-specs.md.
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
namespace Ev
{
// tricks & combos
constexpr const char* Trick = "TRICK";
constexpr const char* ComboStart = "COMBO_START";
constexpr const char* ComboExtend = "COMBO_EXTEND";
constexpr const char* ComboBanked = "COMBO_BANKED";
constexpr const char* ComboLost = "COMBO_LOST";
constexpr const char* Bail = "BAIL";
constexpr const char* NewBest = "NEW_BEST";
// rider states
constexpr const char* ManualStart = "MANUAL_START";
constexpr const char* ManualEnd = "MANUAL_END";
constexpr const char* GrindStart = "GRIND_START";
constexpr const char* GrindEnd = "GRIND_END";
constexpr const char* WallRideStart = "WALLRIDE_START";
constexpr const char* WallRideEnd = "WALLRIDE_END";
constexpr const char* AirStart = "AIR_START";
constexpr const char* Land = "LAND";
constexpr const char* BalanceWarn = "BALANCE_WARN";
// graffiti
constexpr const char* SprayStart = "SPRAY_START";
constexpr const char* SprayProgress = "SPRAY_PROGRESS";
constexpr const char* SprayCancel = "SPRAY_CANCEL";
constexpr const char* SprayComplete = "SPRAY_COMPLETE";
constexpr const char* DecalPlace = "DECAL_PLACE";
constexpr const char* PaintEmpty = "PAINT_EMPTY";
constexpr const char* PaintRefill = "PAINT_REFILL";
constexpr const char* TerritoryChanged = "TERRITORY_CHANGED";
constexpr const char* TerritoryCaptured = "TERRITORY_CAPTURED";
constexpr const char* TerritoryLost = "TERRITORY_LOST";
constexpr const char* RepTierUp = "REP_TIER_UP";
constexpr const char* RivalRetag = "RIVAL_RETAG";
// police & npcs
constexpr const char* Crime = "CRIME";
constexpr const char* HeatUp = "HEAT_UP";
constexpr const char* HeatDown = "HEAT_DOWN";
constexpr const char* ChaseStart = "CHASE_START";
constexpr const char* ChaseEscaped = "CHASE_ESCAPED";
constexpr const char* Busted = "BUSTED";
constexpr const char* PedPanic = "PED_PANIC";
constexpr const char* PedHit = "PED_HIT";
constexpr const char* PedCheer = "PED_CHEER";
constexpr const char* RivalRaceStart = "RIVAL_RACE_START";
constexpr const char* RaceCheckpoint = "RACE_CHECKPOINT";
constexpr const char* RivalDefeated = "RIVAL_DEFEATED";
constexpr const char* RivalWon = "RIVAL_WON";
// missions & world
constexpr const char* DistrictEnter = "DISTRICT_ENTER";
constexpr const char* DistrictUnlocked = "DISTRICT_UNLOCKED";
constexpr const char* MissionStart = "MISSION_START";
constexpr const char* ObjectiveProgress = "OBJECTIVE_PROGRESS";
constexpr const char* ObjectiveComplete = "OBJECTIVE_COMPLETE";
constexpr const char* Checkpoint = "CHECKPOINT";
constexpr const char* MissionComplete = "MISSION_COMPLETE";
constexpr const char* MissionFailed = "MISSION_FAILED";
constexpr const char* MissionUnlocked = "MISSION_UNLOCKED";
constexpr const char* TimerWarning = "TIMER_WARNING";
// rival faction squads (VISION_AND_SPECS §2E)
constexpr const char* SquadSpawn = "SQUAD_SPAWN";           // id faction, value squad size (4)
constexpr const char* SquadDespawn = "SQUAD_DESPAWN";       // id faction
constexpr const char* FactionEncounter = "FACTION_ENCOUNTER"; // id faction, value hostility
constexpr const char* FactionObserve = "FACTION_OBSERVE";   // id faction, value hostility
constexpr const char* FactionRespect = "FACTION_RESPECT";   // id faction, value player rep
constexpr const char* FactionChallenge = "FACTION_CHALLENGE"; // id faction, value target
constexpr const char* FactionProgress = "FACTION_PROGRESS"; // id faction, value progress
constexpr const char* FactionWon = "FACTION_CHALLENGE_WON"; // id faction, value reward money
constexpr const char* FactionLost = "FACTION_CHALLENGE_LOST"; // id faction, value new hostility
constexpr const char* FactionHostility = "FACTION_HOSTILITY"; // id faction, value hostility
constexpr const char* FactionHunt = "FACTION_HUNT";         // id faction, value hostility
constexpr const char* FactionKnockdown = "FACTION_KNOCKDOWN"; // id faction
} // namespace Ev

struct GameplayEvent
{
    double time = 0.0;
    std::string type;
    std::string id;
    double value = 0.0;
};

class EventLog
{
  public:
    void Emit(const std::string& type, const std::string& id = "", double value = 0.0)
    {
        GameplayEvent e;
        e.time = time;
        e.type = type;
        e.id = id;
        e.value = value;
        events.push_back(e);
    }
    std::vector<GameplayEvent> Drain()
    {
        std::vector<GameplayEvent> out;
        out.swap(events);
        return out;
    }
    std::vector<GameplayEvent> events;
    double time = 0.0;
};
} // namespace Gameplay
} // namespace CyberSkate
