#pragma once
#include "../AI/NPCController.h"
#include "../AI/PoliceAI.h"
#include "../AI/CrewAI.h"
#include "../AI/PedestrianConfig.h"
#include "../AI/RivalCrewAI.h"
#include <string>
#include <vector>

namespace CyberSkate
{
// One spawned rival faction squad (§2E): 1 unique leader + 3 identical GPU-instanced members.
struct RivalSquadSpawn
{
    std::string faction;
    RivalCrewAI brain;
    CrewAI leader;
    CrewAI members[SquadMembers];
    std::string leaderModel;     // unique mesh, drawn once
    std::string memberModel;     // shared mesh + material
    std::string instancingGroup; // one instanced batch (count 3) per squad
};

class PopulationManager
{
  public:
    void SpawnPedestrians();
    void SpawnTraffic();
    void SpawnPolice();
    void BeginChase();
    void IncreaseUnits();
    void IncreaseAlert();
    void SpawnRivalCrews();
    // §2E squads (driven by Gameplay SQUAD_SPAWN / SQUAD_DESPAWN / FACTION_HOSTILITY events)
    bool SpawnRivalSquad(const std::string& factionId);
    void DespawnRivalSquad(const std::string& factionId);
    void SetFactionHostility(const std::string& factionId, int hostility);
    void SetPlayerReputation(int rep);
    const std::vector<RivalSquadSpawn>& GetRivalSquads() const;
    int GetRivalSquadCount() const;
    int GetRivalLeaderCount() const;      // unique meshes
    int GetInstancedRivalMembers() const; // GPU-instanced copies (3 per squad)
    int GetRivalInstanceBatches() const;  // instanced draw batches (1 per squad)
    void Clear();
    void Update(float playerSpeed, float dt);
    void Update();
    int GetPedestrianCount() const;
    int GetTrafficCount() const;

  private:
    std::vector<NPCController> pedestrians;
    std::vector<PoliceAI> police;
    std::vector<CrewAI> crews;
    std::vector<RivalSquadSpawn> squads;
    PedestrianConfig config;
    int traffic = 0;
};
} // namespace CyberSkate
