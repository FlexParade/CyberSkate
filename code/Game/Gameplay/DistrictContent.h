#pragma once
// Data tables for Downtown & Harbor: tag spots, paint shops, police, pedestrians,
// rivals, checkpoint routes and missions. Mirrored by WebDemo/game/gameplay/content.ts.
#include "GameplayTypes.h"
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
enum class TagSize
{
    Tag,
    ThrowUp,
    Piece,
    Mural
};

const char* TagSizeName(TagSize s);

struct TagSizeRules
{
    double sprayTime; // seconds of holding spray
    double paintCost; // % of tank
    int rep;
    int money;
    int style;
    const char* decalPrefix;
    int decalWidth;
    int decalHeight;
};
const TagSizeRules& RulesFor(TagSize s);

struct TagSpotDef
{
    std::string id;
    std::string district;
    TagSize size;
    GVec pos;
    double radius;
    bool restricted;
    std::string owner; // "" none, "player", or rival crew id
    std::string decalId;
};

struct PaintShopDef
{
    std::string id;
    std::string district;
    GVec pos;
    double radius;
};

struct PedRouteDef
{
    std::string id;
    std::string district;
    std::vector<GVec> points;
};

struct RivalDef
{
    std::string id;     // crew id
    std::string name;   // display
    std::string district;
    double speed;
    std::vector<GVec> racePath;
};

struct RouteDef
{
    std::string id;
    std::vector<GVec> points;
    double radius;
};

struct DistrictDef
{
    std::string id;
    std::vector<GVec> policeSpawns;
    std::vector<GVec> patrolRoute;
    bool policeArea; // patrol officer present at heat 0
};

enum class ObjectiveKind
{
    Tricks,      // land N tricks (target: "" any, category name, or trick display name)
    Grinds,      // start N grinds
    WallRides,   // start N wall rides
    ManualTime,  // seconds in manual
    Multiplier,  // reach combo multiplier N
    BankScore,   // single banked combo >= N
    TotalScore,  // banked score during mission >= N
    Tag,         // tag spot `target` (or N spots in mission district when target empty)
    Checkpoints, // ride route `target` in order
    Escape,      // escape a police chase
    Race         // beat rival `target`
};

const char* ObjectiveKindName(ObjectiveKind k);

struct ObjectiveDef
{
    ObjectiveKind kind;
    std::string target;
    double amount;
    std::string label;
};

struct RewardDef
{
    int money = 0;
    int rep = 0;
    int style = 0;
    std::string unlock; // gear / character / district unlock id
};

struct MissionDef
{
    std::string id;
    std::string district;
    std::string title;
    double timeLimit; // 0 = untimed
    std::vector<std::string> prerequisites;
    int minRep;
    std::vector<ObjectiveDef> objectives;
    RewardDef reward;
};

const std::vector<DistrictDef>& Districts();
const DistrictDef* FindDistrict(const std::string& id);
const std::vector<TagSpotDef>& TagSpots();
const std::vector<PaintShopDef>& PaintShops();
const std::vector<PedRouteDef>& PedRoutes();
const std::vector<RivalDef>& Rivals();
const RivalDef* FindRival(const std::string& id);
const std::vector<RouteDef>& Routes();
const RouteDef* FindRoute(const std::string& id);
const std::vector<MissionDef>& Missions();
const MissionDef* FindMissionDef(const std::string& id);

struct RepTier
{
    const char* name;
    int threshold;
};
const std::vector<RepTier>& RepTiers();
int RepTierIndex(long rep);
} // namespace Gameplay
} // namespace CyberSkate
