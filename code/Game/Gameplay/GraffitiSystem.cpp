#include "GraffitiSystem.h"
#include <cmath>

namespace CyberSkate
{
namespace Gameplay
{
GraffitiSystem::GraffitiSystem()
{
    Reset();
}

void GraffitiSystem::Reset()
{
    spots.clear();
    for (const TagSpotDef& def : TagSpots())
    {
        TagSpotState s;
        s.def = &def;
        s.owner = def.owner;
        s.progress = 0.0;
        spots.push_back(s);
    }
    paint = 100.0;
    rep = 0;
    money = 0;
    style = 0;
    tier = 0;
    activeSpot.clear();
    emptyWarned = false;
}

TagSpotState* GraffitiSystem::NearestOpen(const GVec& pos, const std::string& district)
{
    TagSpotState* best = nullptr;
    double bestD = 1e9;
    for (TagSpotState& s : spots)
    {
        if (s.def->district != district || s.owner == playerCrew)
            continue;
        double d = Dist2D(pos, s.def->pos);
        if (d <= s.def->radius && d < bestD)
        {
            best = &s;
            bestD = d;
        }
    }
    return best;
}

const TagSpotState* GraffitiSystem::Find(const std::string& id) const
{
    for (const TagSpotState& s : spots)
        if (s.def->id == id)
            return &s;
    return nullptr;
}

double GraffitiSystem::DistrictControl(const std::string& district) const
{
    int total = 0;
    int owned = 0;
    for (const TagSpotState& s : spots)
    {
        if (s.def->district != district)
            continue;
        total++;
        if (s.owner == playerCrew)
            owned++;
    }
    return total ? (double)owned / (double)total : 0.0;
}

void GraffitiSystem::AddRep(long amount, EventLog& log)
{
    rep += amount;
    int t = RepTierIndex(rep);
    if (t > tier)
    {
        tier = t;
        log.Emit(Ev::RepTierUp, RepTiers()[t].name, (double)rep);
    }
}

void GraffitiSystem::Complete(TagSpotState& spot, EventLog& log)
{
    const TagSizeRules& rules = RulesFor(spot.def->size);
    double before = DistrictControl(spot.def->district);
    spot.owner = playerCrew;
    spot.progress = 1.0;
    activeSpot.clear();
    money += rules.money;
    style += rules.style;
    log.Emit(Ev::SprayComplete, spot.def->id, (double)rules.rep);
    log.Emit(Ev::DecalPlace, spot.def->decalId, (double)rules.decalWidth / (double)rules.decalHeight);
    AddRep(rules.rep, log);
    if (spot.def->restricted)
        log.Emit(Ev::Crime, "restricted_tag", 1.2);
    double after = DistrictControl(spot.def->district);
    log.Emit(Ev::TerritoryChanged, spot.def->district, after);
    if (before < 0.6 && after >= 0.6)
        log.Emit(Ev::TerritoryCaptured, spot.def->district, after);
}

void GraffitiSystem::Update(double dt, const GVec& riderPos, bool sprayHeld,
                            const std::string& district, EventLog& log)
{
    for (const PaintShopDef& shop : PaintShops())
    {
        if (shop.district == district && Dist2D(riderPos, shop.pos) <= shop.radius && paint < 100.0)
        {
            paint = 100.0;
            emptyWarned = false;
            log.Emit(Ev::PaintRefill, shop.id, paint);
        }
    }
    TagSpotState* spot = sprayHeld ? NearestOpen(riderPos, district) : nullptr;
    if (!activeSpot.empty() && (!spot || spot->def->id != activeSpot))
    {
        const TagSpotState* prev = Find(activeSpot);
        log.Emit(Ev::SprayCancel, activeSpot, prev ? prev->progress : 0.0);
        activeSpot.clear();
    }
    if (!spot)
    {
        paint = paint + paintRegen * dt;
        if (paint > 100.0)
            paint = 100.0;
        return;
    }
    if (paint <= 0.0)
    {
        if (!emptyWarned)
        {
            emptyWarned = true;
            log.Emit(Ev::PaintEmpty, spot->def->id, 0.0);
        }
        return;
    }
    const TagSizeRules& rules = RulesFor(spot->def->size);
    if (activeSpot.empty())
    {
        activeSpot = spot->def->id;
        log.Emit(Ev::SprayStart, activeSpot, spot->progress);
    }
    double rate = dt / rules.sprayTime;
    double before = spot->progress;
    spot->progress += rate;
    paint -= rules.paintCost * rate;
    if (paint < 0.0)
        paint = 0.0;
    for (int q = 1; q <= 3; q++)
    {
        double mark = q * 0.25;
        if (before < mark && spot->progress >= mark)
            log.Emit(Ev::SprayProgress, spot->def->id, mark);
    }
    if (spot->progress >= 1.0)
        Complete(*spot, log);
}

bool GraffitiSystem::RivalRetag(const std::string& spotId, const std::string& crew, EventLog& log)
{
    for (TagSpotState& s : spots)
    {
        if (s.def->id != spotId || s.owner != playerCrew)
            continue;
        double before = DistrictControl(s.def->district);
        s.owner = crew;
        s.progress = 0.0;
        log.Emit(Ev::RivalRetag, spotId, 0.0);
        double after = DistrictControl(s.def->district);
        log.Emit(Ev::TerritoryChanged, s.def->district, after);
        if (before >= 0.6 && after < 0.6)
            log.Emit(Ev::TerritoryLost, s.def->district, after);
        return true;
    }
    return false;
}
} // namespace Gameplay
} // namespace CyberSkate
