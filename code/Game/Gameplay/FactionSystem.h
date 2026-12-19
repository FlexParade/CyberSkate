#pragma once
// Rival faction squads (VISION_AND_SPECS v1.5 §2E): 4 factions, each spawned per district as a
// coordinated 4-skater squad = 1 unique leader + 3 identical GPU-instanced members, with
// faction-specific hostility, reputation and territory-challenge behaviour.
// Mirrored 1:1 by WebDemo/game/gameplay/factions.ts.
#include "../AI/FactionData.h"
#include "GameplayEvents.h"
#include "GameplayTypes.h"
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
class GraffitiSystem;
class RivalSystem;

enum class SquadState
{
    Patrol,
    Challenge,
    Cooldown,
    Hunt
};
const char* SquadStateName(SquadState s);

struct SquadMember
{
    bool leader = false;
    int instanceIndex = -1; // -1 leader (unique mesh), 0..2 instanced member slot
    std::string model;      // leaderModel / memberModel
    GVec pos;
    double dirX = 0.0;      // facing (unit vector on XZ)
    double dirZ = -1.0;
};

struct RivalSquad
{
    const FactionData* faction = nullptr;
    std::string district;
    SquadState state = SquadState::Patrol;
    SquadMember members[SquadSize]; // [0] leader, [1..3] instanced members
    std::vector<GVec> patrol;
    int patrolIndex = 1;
    double hostility = 0.0;
    long factionRep = 0;
    double cooldown = 0.0;
    double challengeTime = 0.0;
    double progress = 0.0;
    int wins = 0;
    int losses = 0;
};

class FactionSystem
{
  public:
    // Spawns one squad for every faction whose home or contested district is `district`.
    void SetDistrict(const std::string& district, EventLog& log);
    void OnEvent(const GameplayEvent& e, GraffitiSystem& graffiti, RivalSystem& rivals, EventLog& log);
    // Returns true when a hunting squad knocks the rider down (host should bail).
    bool Update(double dt, const RiderSnapshot& rider, bool missionActive, long playerRep,
                GraffitiSystem& graffiti, RivalSystem& rivals, EventLog& log);
    RivalSquad* Find(const std::string& factionId);
    const RivalSquad* Active() const; // squad currently challenging the player
    int InstancedMemberCount() const; // = squads * 3 (one instanced batch per faction)

    std::vector<RivalSquad> squads;
    // persistent per-faction standing (survives district changes)
    std::vector<double> hostility; // indexed like RivalFactions()
    std::vector<long> reputation;
    long pendingMoney = 0;
    long pendingRep = 0;
    double encounterRadius = 8.0;
    double knockdownRadius = 1.2;
    double encounterCooldown = 20.0;

  private:
    int FactionIndex(const FactionData* f) const;
    void Resolve(RivalSquad& s, bool won, GraffitiSystem& graffiti, EventLog& log);
    void SetHostility(RivalSquad& s, double h, EventLog& log);
    void PlaceFormation(RivalSquad& s);
};

// Formation slots behind the leader in leader-local space (right, back), metres.
const std::vector<GVec>& SquadFormation();
// Patrol loop for faction `factionId` in `district` (empty when the faction is absent).
std::vector<GVec> SquadPatrol(const std::string& factionId, const std::string& district);
} // namespace Gameplay
} // namespace CyberSkate
