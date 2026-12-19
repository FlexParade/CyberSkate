#pragma once
// Rival faction identity + behaviour data (VISION_AND_SPECS v1.5 §2E, LOCKED).
// 4 rival factions; each spawns as a 4-skater squad: 1 unique leader + 3 identical,
// GPU-instanced crew members (§2D instancing budgets). Mirrored 1:1 by
// WebDemo/game/gameplay/factions.ts (FACTIONS). Consumed by Game/Gameplay/FactionSystem,
// Game/AI/RivalCrewAI and Game/World/PopulationManager.
#include <string>
#include <vector>

namespace CyberSkate
{
enum class FactionChallenge
{
    TrickBattle, // score `challengeTarget` trick points before the timer runs out
    Race,        // beat the faction's racer over its checkpoint route (Gameplay::RivalSystem)
    TagWar,      // complete `challengeTarget` tags before the timer runs out
    AirBattle    // land `challengeTarget` airs before the timer runs out
};

// One patrol loop in a district (district-local metres, XZ plane).
struct FactionPatrolPoint
{
    float x;
    float z;
};
struct FactionPatrol
{
    std::string district;
    std::vector<FactionPatrolPoint> points;
};

// One rival crew (docs/RIVAL_CREWS_CATALOG.md, assets/ui/crews/rival-crews.json). Everything that
// follows from the crew id is derived by MakeFaction() using the studio file conventions, so a new
// crew (#5-#20) is ONE row in RivalFactions() plus its patrol loop; no other code changes.
struct FactionData
{
    std::string name;     // crew id, e.g. "neon_phantoms" (matches the catalog / manifests)
    int reputation = 0;   // player's standing with this faction (runtime, starts 0)
    int hostility = 0;    // base hostility 0..100 (runtime value lives in the squad)
    std::string displayName;
    int catalogIndex = 0;          // # in RIVAL_CREWS_CATALOG.md
    std::string homeDistrict;      // squads always patrol here
    std::string contestedDistrict; // optional second district where this faction raids
    std::string colorPrimary;      // hex; member primary (celMaterialPreset)
    std::string colorSecondary;
    std::string tagText;           // catalog "Tag" column, e.g. "PHANTOMS"
    std::string conceptPath;           // assets/concepts/rival_<id>.jpg
    // derived by file convention (see MakeFaction)
    std::string emblem;            // HUD badge id  -> assets/ui/crews/crew_<id>_badge.png
    std::string badgePath;
    std::string portraitPath;      // assets/ui/crews/crew_<id>_leader_portrait.png
    std::string signatureTag;      // decal id      -> assets/graffiti/crews/crew_tag_<id>.png
    std::string tagPath;
    std::string leaderId;          // unique crew-leader character id
    std::string leaderName;
    std::string leaderModel;       // models/npcs/npc_rival_<id>_leader.glb  (1 unique mesh)
    std::string memberModel;       // models/npcs/npc_rival_<id>_member.glb  (instanced x3)
    std::string instancingGroup;   // model_manifest "instancing_group": rival_<id>_member
    FactionChallenge challenge = FactionChallenge::TrickBattle;
    double challengeTarget = 0.0;
    double challengeTime = 30.0;   // seconds
    long rewardMoney = 0;
    long rewardRep = 0;
    long respectRep = 1500;        // global rep at which the faction stops challenging
    double squadSpeed = 4.0;       // patrol speed (m/s)
    double huntSpeed = 9.0;        // speed when hostility >= HuntHostility
    std::vector<FactionPatrol> patrols;
};

// Row = the hand-authored part of a crew; MakeFaction() adds the convention-derived fields.
struct FactionRow
{
    const char* id;
    const char* displayName;
    int catalogIndex;
    const char* home;
    const char* contested;
    const char* primary;
    const char* secondary;
    const char* tagText;
    const char* leaderId;
    const char* leaderName;
    int hostility;
    FactionChallenge challenge;
    double target;
    double time;
    long money;
    long rep;
    long respectRep;
    double squadSpeed;
    double huntSpeed;
    std::vector<FactionPatrol> patrols;
};

inline FactionData MakeFaction(const FactionRow& r)
{
    FactionData f;
    const std::string id = r.id;
    f.name = id;
    f.hostility = r.hostility;
    f.displayName = r.displayName;
    f.catalogIndex = r.catalogIndex;
    f.homeDistrict = r.home;
    f.contestedDistrict = r.contested;
    f.colorPrimary = r.primary;
    f.colorSecondary = r.secondary;
    f.tagText = r.tagText;
    f.conceptPath = "assets/concepts/rival_" + id + ".jpg";
    f.emblem = "crew_" + id + "_badge";
    f.badgePath = "Assets/ui/crews/crew_" + id + "_badge.png";
    f.portraitPath = "Assets/ui/crews/crew_" + id + "_leader_portrait.png";
    f.signatureTag = "crew_tag_" + id;
    f.tagPath = "Assets/graffiti/crews/crew_tag_" + id + ".png";
    f.leaderId = r.leaderId;
    f.leaderName = r.leaderName;
    f.leaderModel = "Assets/npcs/npc_rival_" + id + "_leader.glb";
    f.memberModel = "Assets/npcs/npc_rival_" + id + "_member.glb";
    f.instancingGroup = "rival_" + id + "_member";
    f.challenge = r.challenge;
    f.challengeTarget = r.target;
    f.challengeTime = r.time;
    f.rewardMoney = r.money;
    f.rewardRep = r.rep;
    f.respectRep = r.respectRep;
    f.squadSpeed = r.squadSpeed;
    f.huntSpeed = r.huntSpeed;
    f.patrols = r.patrols;
    return f;
}

constexpr int SquadSize = 4;           // 1 leader + 3 members
constexpr int SquadMembers = 3;        // GPU-instanced copies per squad
constexpr double ObserveHostility = 25.0; // below: squad only observes / taunts
constexpr double HuntHostility = 90.0;    // at/above: leader hunts the rider (knockdown)

// The 4 core crews (#1-#4). Crews #5-#20 (RIVAL_CREWS_CATALOG.md): add a FactionRow here and a patrol
// loop for the district it should appear in; squads, HUD, streaming placements and tests pick it up.
inline const std::vector<FactionData>& RivalFactions()
{
    using C = FactionChallenge;
    static const std::vector<FactionData> f = {
        MakeFaction({"neon_phantoms", "Neon Phantoms", 1, "Downtown", "", "#ff0084", "#00d8ff", "PHANTOMS", "oni", "ONI",
                     40, C::TrickBattle, 2500.0, 30.0, 300, 150, 1500, 4.0, 9.0,
                     {{"Downtown", {{-12, -16}, {-12, -28}, {-4, -28}, {-4, -16}}}}}),
        MakeFaction({"iron_tide", "Iron Tide", 2, "Harbor", "", "#f4c40f", "#1a2e5a", "IRON TIDE", "dockboss", "DOCKBOSS",
                     55, C::Race, 1.0, 60.0, 400, 200, 1500, 4.5, 10.0,
                     {{"Harbor", {{-12, -10}, {-12, -22}, {-6, -22}, {-6, -10}}}}}),
        MakeFaction({"volt_vandals", "Volt Vandals", 3, "Industrial", "Harbor", "#b8ff00", "#ff5e00", "VOLT", "tesla", "TESLA",
                     75, C::TagWar, 1.0, 40.0, 350, 180, 2500, 3.5, 9.5,
                     {{"Harbor", {{6, -12}, {12, -24}, {6, -32}, {2, -22}}},
                      {"Industrial", {{-10, -10}, {10, -10}, {10, -30}, {-10, -30}}}}}),
        MakeFaction({"sky_reapers", "Sky Reapers", 4, "Rooftops", "Downtown", "#5b2be0", "#d4af37", "SKY REAPERS", "ace", "ACE",
                     30, C::AirBattle, 3.0, 25.0, 250, 120, 1000, 5.0, 11.0,
                     {{"Downtown", {{8, -20}, {14, -30}, {8, -36}, {2, -30}}},
                      {"Rooftops", {{-8, -8}, {8, -8}, {8, -24}, {-8, -24}}}}}),
    };
    return f;
}

inline const FactionData* FindFaction(const std::string& id)
{
    for (const FactionData& d : RivalFactions())
        if (d.name == id)
            return &d;
    return nullptr;
}

inline const char* FactionChallengeName(FactionChallenge c)
{
    switch (c)
    {
    case FactionChallenge::TrickBattle: return "trick_battle";
    case FactionChallenge::Race: return "race";
    case FactionChallenge::TagWar: return "tag_war";
    case FactionChallenge::AirBattle: return "air_battle";
    }
    return "trick_battle";
}
} // namespace CyberSkate
