#include "PopulationManager.h"

namespace CyberSkate
{
void PopulationManager::SpawnPedestrians()
{
    for (int i = 0; i < 4; i++)
    {
        (void)i;
        NPCController npc;
        pedestrians.push_back(npc);
    }
}

void PopulationManager::SpawnTraffic()
{
    traffic += 3;
}

void PopulationManager::SpawnPolice()
{
    PoliceAI officer;
    police.push_back(officer);
}

void PopulationManager::BeginChase()
{
    for (auto& officer : police)
        officer.BeginChase();
}

void PopulationManager::IncreaseUnits()
{
    PoliceAI officer;
    officer.BeginChase();
    officer.IncreaseUnits();
    police.push_back(officer);
}

void PopulationManager::IncreaseAlert()
{
    if (police.empty())
    {
        PoliceAI officer;
        police.push_back(officer);
    }
    for (auto& officer : police)
        officer.IncreaseAlert();
}

void PopulationManager::SpawnRivalCrews()
{
    CrewAI crew;
    crew.Patrol();
    crews.push_back(crew);
}

bool PopulationManager::SpawnRivalSquad(const std::string& factionId)
{
    const FactionData* f = FindFaction(factionId);
    if (!f)
        return false;
    DespawnRivalSquad(factionId);
    RivalSquadSpawn s{f->name, RivalCrewAI(*f), CrewAI(), {}, f->leaderModel, f->memberModel,
                      f->instancingGroup};
    s.leader.Patrol();
    for (CrewAI& m : s.members)
        m.Patrol();
    squads.push_back(s);
    return true;
}

void PopulationManager::DespawnRivalSquad(const std::string& factionId)
{
    for (size_t i = 0; i < squads.size(); i++)
        if (squads[i].faction == factionId)
        {
            squads.erase(squads.begin() + (long)i);
            return;
        }
}

void PopulationManager::SetFactionHostility(const std::string& factionId, int hostility)
{
    for (RivalSquadSpawn& s : squads)
        if (s.faction == factionId)
        {
            s.brain.SetHostility(hostility);
            if (s.brain.GetAggression() >= 2)
            {
                s.leader.ChallengePlayer();
                for (CrewAI& m : s.members)
                    m.ChallengePlayer();
            }
        }
}

void PopulationManager::SetPlayerReputation(int rep)
{
    for (RivalSquadSpawn& s : squads)
        s.brain.SetPlayerReputation(rep);
}

const std::vector<RivalSquadSpawn>& PopulationManager::GetRivalSquads() const { return squads; }
int PopulationManager::GetRivalSquadCount() const { return (int)squads.size(); }
int PopulationManager::GetRivalLeaderCount() const { return (int)squads.size(); }
int PopulationManager::GetInstancedRivalMembers() const { return (int)squads.size() * SquadMembers; }
int PopulationManager::GetRivalInstanceBatches() const { return (int)squads.size(); }

void PopulationManager::Clear()
{
    pedestrians.clear();
    police.clear();
    crews.clear();
    traffic = 0; // rival squads persist: they belong to the district, not the police wave
}

void PopulationManager::Update(float playerSpeed, float dt)
{
    for (auto& npc : pedestrians)
    {
        if (playerSpeed > 9.0f)
            npc.ReactToPlayer();
        npc.Update(dt);
    }
    for (auto& officer : police)
        officer.Update(dt);
}

void PopulationManager::Update()
{
    Update(0.0f, 0.016f);
}

int PopulationManager::GetPedestrianCount() const
{
    return (int)pedestrians.size();
}

int PopulationManager::GetTrafficCount() const
{
    return traffic;
}
} // namespace CyberSkate
