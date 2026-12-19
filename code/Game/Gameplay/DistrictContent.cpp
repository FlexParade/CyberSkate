#include "DistrictContent.h"

namespace CyberSkate
{
namespace Gameplay
{
const char* TagSizeName(TagSize s)
{
    switch (s)
    {
    case TagSize::Tag: return "tag";
    case TagSize::ThrowUp: return "throwup";
    case TagSize::Piece: return "piece";
    case TagSize::Mural: return "mural";
    }
    return "tag";
}

const TagSizeRules& RulesFor(TagSize s)
{
    static const TagSizeRules rules[] = {
        {1.2, 15.0, 25, 50, 10, "decal_tag", 1024, 512},
        {2.0, 30.0, 60, 100, 25, "decal_throwup", 2048, 1024},
        {3.5, 50.0, 120, 200, 50, "decal_piece", 4096, 1024},
        {6.0, 80.0, 250, 400, 100, "decal_mural", 4096, 2048},
    };
    return rules[(int)s];
}

const char* ObjectiveKindName(ObjectiveKind k)
{
    switch (k)
    {
    case ObjectiveKind::Tricks: return "tricks";
    case ObjectiveKind::Grinds: return "grinds";
    case ObjectiveKind::WallRides: return "wallrides";
    case ObjectiveKind::ManualTime: return "manual_time";
    case ObjectiveKind::Multiplier: return "multiplier";
    case ObjectiveKind::BankScore: return "bank_score";
    case ObjectiveKind::TotalScore: return "total_score";
    case ObjectiveKind::Tag: return "tag";
    case ObjectiveKind::Checkpoints: return "checkpoints";
    case ObjectiveKind::Escape: return "escape";
    case ObjectiveKind::Race: return "race";
    }
    return "tricks";
}

const std::vector<DistrictDef>& Districts()
{
    static const std::vector<DistrictDef> d = {
        {"Downtown",
         {GVec(0, 0, -38), GVec(15, 0, 8)},
         {GVec(-12, 0, -20), GVec(12, 0, -20), GVec(12, 0, 0), GVec(-12, 0, 0)},
         true},
        {"Harbor",
         {GVec(-15, 0, -38), GVec(15, 0, -38)},
         {GVec(-14, 0, -32), GVec(14, 0, -32), GVec(14, 0, -10), GVec(-14, 0, -10)},
         true},
    };
    return d;
}

const DistrictDef* FindDistrict(const std::string& id)
{
    for (const DistrictDef& d : Districts())
        if (d.id == id)
            return &d;
    return nullptr;
}

const std::vector<TagSpotDef>& TagSpots()
{
    static const std::vector<TagSpotDef> s = {
        {"DT_WALL_01", "Downtown", TagSize::Tag, GVec(10.4, 1.2, -4), 2.5, false, "", "gfx_chrom_tag"},
        {"DT_WALL_02", "Downtown", TagSize::ThrowUp, GVec(10.4, 1.6, 6), 2.5, false, "", "gfx_boost"},
        {"DT_ALLEY_01", "Downtown", TagSize::Tag, GVec(-14, 1.2, -12), 2.5, false, "neon_phantoms", "gfx_no_rules"},
        {"DT_BILLBOARD_01", "Downtown", TagSize::Piece, GVec(-12, 3.0, -30), 3.0, false, "", "gfx_skate_or_die_downtown"},
        {"DT_POLICE_HQ", "Downtown", TagSize::Mural, GVec(14, 2.0, -36), 3.0, true, "", "gfx_take_back_the_block_mural"},
        {"HB_CONTAINER_01", "Harbor", TagSize::ThrowUp, GVec(-10, 1.4, -8), 2.5, false, "iron_tide", "gfx_no_limits_harbor"},
        {"HB_CONTAINER_02", "Harbor", TagSize::Tag, GVec(-10, 1.2, 4), 2.5, false, "", "gfx_sk8_or_die"},
        {"HB_CRANE_01", "Harbor", TagSize::Piece, GVec(6, 4.0, -28), 3.0, false, "", "gfx_harbour_district"},
        {"HB_WAREHOUSE_01", "Harbor", TagSize::Mural, GVec(14, 2.5, -14), 3.0, false, "iron_tide", "gfx_wildstyle_orange_lime"},
        {"HB_CUSTOMS_01", "Harbor", TagSize::Piece, GVec(0, 2.0, -38), 3.0, true, "", "gfx_rebirth"},
    };
    return s;
}

const std::vector<PaintShopDef>& PaintShops()
{
    static const std::vector<PaintShopDef> s = {
        {"DT_PAINT_SHOP", "Downtown", GVec(-6, 0, 8), 3.0},
        {"HB_PAINT_SHOP", "Harbor", GVec(8, 0, 8), 3.0},
    };
    return s;
}

const std::vector<PedRouteDef>& PedRoutes()
{
    static const std::vector<PedRouteDef> r = {
        {"DT_PED_01", "Downtown", {GVec(-16, 0, 14), GVec(-6, 0, 14)}},
        {"DT_PED_02", "Downtown", {GVec(-6, 0, -10), GVec(-6, 0, -22)}},
        {"DT_PED_03", "Downtown", {GVec(6, 0, -14), GVec(6, 0, -26)}},
        {"DT_PED_04", "Downtown", {GVec(-10, 0, -34), GVec(10, 0, -34)}},
        {"HB_PED_01", "Harbor", {GVec(-2, 0, 0), GVec(-2, 0, -16)}},
        {"HB_PED_02", "Harbor", {GVec(4, 0, -20), GVec(12, 0, -20)}},
        {"HB_PED_03", "Harbor", {GVec(-12, 0, -24), GVec(-4, 0, -34)}},
    };
    return r;
}

const std::vector<RivalDef>& Rivals()
{
    static const std::vector<RivalDef> r = {
        {"neon_phantoms", "NEON PHANTOMS", "Downtown", 11.0,
         {GVec(0, 0, 4), GVec(0, 0, -14), GVec(-10, 0, -26), GVec(8, 0, -34), GVec(12, 0, -10), GVec(4, 0, 6)}},
        {"iron_tide", "IRON TIDE", "Harbor", 12.5,
         {GVec(0, 0, 6), GVec(-8, 0, -6), GVec(-12, 0, -30), GVec(10, 0, -36), GVec(14, 0, -4), GVec(0, 0, 6)}},
    };
    return r;
}

const RivalDef* FindRival(const std::string& id)
{
    for (const RivalDef& r : Rivals())
        if (r.id == id)
            return &r;
    return nullptr;
}

const std::vector<RouteDef>& Routes()
{
    static const std::vector<RouteDef> r = {
        {"DT_PLAZA", {GVec(0, 0, -10), GVec(-12, 0, -24), GVec(10, 0, -34), GVec(12, 0, 0)}, 4.0},
        {"HB_RUN", {GVec(-8, 0, -6), GVec(-12, 0, -30), GVec(10, 0, -36), GVec(14, 0, -4), GVec(0, 0, 6)}, 4.0},
    };
    return r;
}

const RouteDef* FindRoute(const std::string& id)
{
    for (const RouteDef& r : Routes())
        if (r.id == id)
            return &r;
    return nullptr;
}

const std::vector<MissionDef>& Missions()
{
    using K = ObjectiveKind;
    static const std::vector<MissionDef> m = {
        {"DT_01", "Downtown", "First Push", 0, {}, 0,
         {{K::Tricks, "", 3, "Land 3 tricks"}},
         {150, 50, 25, ""}},
        {"DT_02", "Downtown", "Neon Lines", 0, {"DT_01"}, 0,
         {{K::Grinds, "", 3, "Grind 3 rails"}, {K::BankScore, "", 2000, "Bank a 2,000 point combo"}},
         {250, 100, 50, "gear_blades"}},
        {"DT_03", "Downtown", "Tag the Block", 0, {"DT_01"}, 0,
         {{K::Tag, "DT_WALL_01", 1, "Tag the shutter wall"},
          {K::Tag, "DT_WALL_02", 1, "Throw up on the side wall"},
          {K::Tag, "DT_BILLBOARD_01", 1, "Piece the billboard"}},
         {400, 200, 75, "district_harbor"}},
        {"DT_04", "Downtown", "Plaza Sprint", 60, {"DT_02"}, 0,
         {{K::Checkpoints, "DT_PLAZA", 4, "Hit every plaza checkpoint"}},
         {300, 120, 60, ""}},
        {"DT_05", "Downtown", "Heat Check", 0, {"DT_03"}, 200,
         {{K::Tag, "DT_POLICE_HQ", 1, "Mural the police HQ"}, {K::Escape, "", 1, "Shake the cops"}},
         {600, 300, 120, ""}},
        {"DT_06", "Downtown", "Rival: Volt Kings", 0, {"DT_04"}, 300,
         {{K::Race, "neon_phantoms", 1, "Beat Neon Phantoms to the finish"}},
         {800, 400, 150, "char_volt"}},
        {"HB_01", "Harbor", "Dockside Flow", 0, {"DT_03"}, 500,
         {{K::WallRides, "", 3, "Wall ride 3 times"}, {K::ManualTime, "", 5, "Manual for 5 seconds total"}},
         {400, 150, 75, ""}},
        {"HB_02", "Harbor", "Crane Lines", 0, {"HB_01"}, 500,
         {{K::Multiplier, "", 6, "Hit a x6 combo"}},
         {500, 200, 100, ""}},
        {"HB_03", "Harbor", "Container Claim", 0, {"HB_01"}, 500,
         {{K::Tag, "", 3, "Claim 3 Harbor spots"}},
         {600, 300, 120, ""}},
        {"HB_04", "Harbor", "Harbor Run", 75, {"HB_02"}, 600,
         {{K::Checkpoints, "HB_RUN", 5, "Run the harbor route"}},
         {500, 200, 100, ""}},
        {"HB_05", "Harbor", "Rival: Tide Breakers", 0, {"HB_03", "HB_04"}, 900,
         {{K::Race, "iron_tide", 1, "Beat Iron Tide"}},
         {1000, 500, 200, "char_tide"}},
        {"HB_06", "Harbor", "Score Attack", 120, {"HB_05"}, 1200,
         {{K::TotalScore, "", 15000, "Bank 15,000 points"}},
         {1500, 600, 300, "board_neon"}},
    };
    return m;
}

const MissionDef* FindMissionDef(const std::string& id)
{
    for (const MissionDef& m : Missions())
        if (m.id == id)
            return &m;
    return nullptr;
}

const std::vector<RepTier>& RepTiers()
{
    static const std::vector<RepTier> t = {
        {"Low", 0}, {"Medium", 500}, {"High", 1500}, {"Legend", 4000}};
    return t;
}

int RepTierIndex(long rep)
{
    int idx = 0;
    const std::vector<RepTier>& t = RepTiers();
    for (int i = 0; i < (int)t.size(); i++)
        if (rep >= t[i].threshold)
            idx = i;
    return idx;
}
} // namespace Gameplay
} // namespace CyberSkate
