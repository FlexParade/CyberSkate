#pragma once
// Rival crew squad brain (VISION_AND_SPECS §2E). One RivalCrewAI drives one faction squad:
// 1 unique leader + 3 identical, GPU-instanced members. The deterministic gameplay rules
// (patrol, encounters, challenges, hunt) live in Game/Gameplay/FactionSystem; this class is the
// host-side attitude/animation hook driven from hostility + player reputation.
#include "FactionData.h"
#include <string>

namespace CyberSkate
{
class RivalCrewAI
{
  public:
    RivalCrewAI();
    explicit RivalCrewAI(const FactionData& faction);
    void ChallengePlayer();
    void DefendTerritory();
    void ChasePlayer();
    void SetPlayerReputation(int rep); // legacy thresholds: Low <500, Medium <1500, High >=1500
    void SetHostility(int hostility);  // 0..100 (FactionSystem value)
    int GetAggression() const;         // 0..4
    int GetHostility() const;
    std::string GetMood() const; // "observe" | "challenge" | "defend" | "chase" | "respect"
    const std::string& GetFaction() const;
    int GetSquadSize() const;        // always SquadSize (4)
    int GetInstancedMembers() const; // always SquadMembers (3)
    const std::string& GetLeaderModel() const;
    const std::string& GetMemberModel() const;
    const std::string& GetInstancingGroup() const;

  private:
    void Refresh();
    int aggression;
    int hostility;
    int playerRep;
    std::string mood;
    std::string faction;
    std::string leaderModel;
    std::string memberModel;
    std::string instancingGroup;
    long respectRep;
};
} // namespace CyberSkate
