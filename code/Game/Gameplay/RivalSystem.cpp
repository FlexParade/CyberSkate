#include "RivalSystem.h"
#include "GraffitiSystem.h"
#include <cmath>

namespace CyberSkate
{
namespace Gameplay
{
void RivalSystem::SetDistrict(const std::string& district)
{
    rivals.clear();
    for (const RivalDef& def : Rivals())
    {
        if (def.district != district)
            continue;
        Rival r;
        r.def = &def;
        r.pos = def.racePath[0];
        rivals.push_back(r);
    }
}

Rival* RivalSystem::Find(const std::string& id)
{
    for (Rival& r : rivals)
        if (r.def->id == id)
            return &r;
    return nullptr;
}

bool RivalSystem::StartRace(const std::string& rivalId, EventLog& log)
{
    Rival* r = Find(rivalId);
    if (!r)
        return false;
    r->state = RivalState::Racing;
    r->pos = r->def->racePath[0];
    r->rivalIndex = 1;
    r->playerIndex = 1;
    log.Emit(Ev::RivalRaceStart, rivalId, (double)r->def->racePath.size());
    return true;
}

void RivalSystem::Update(double dt, const GVec& riderPos, GraffitiSystem& graffiti, EventLog& log)
{
    for (Rival& r : rivals)
    {
        const std::vector<GVec>& path = r.def->racePath;
        int last = (int)path.size() - 1;
        if (r.state == RivalState::Racing)
        {
            if (r.playerIndex <= last && Dist2D(riderPos, path[r.playerIndex]) <= checkpointRadius)
            {
                log.Emit(Ev::RaceCheckpoint, r.def->id, (double)r.playerIndex);
                r.playerIndex++;
                if (r.playerIndex > last)
                {
                    r.state = RivalState::Done;
                    log.Emit(Ev::RivalDefeated, r.def->id, 1.0);
                    continue;
                }
            }
            double gap = (double)(r.playerIndex - r.rivalIndex);
            double rubber = Clamp(gap * 0.05, -0.2, 0.2);
            double step = r.def->speed * (1.0 + rubber) * dt;
            while (step > 0.0 && r.rivalIndex <= last)
            {
                const GVec& t = path[r.rivalIndex];
                double dx = t.x - r.pos.x;
                double dz = t.z - r.pos.z;
                double len = std::hypot(dx, dz);
                if (len <= step)
                {
                    r.pos.x = t.x;
                    r.pos.z = t.z;
                    step -= len;
                    r.rivalIndex++;
                }
                else
                {
                    r.pos.x += dx / len * step;
                    r.pos.z += dz / len * step;
                    step = 0.0;
                }
            }
            if (r.rivalIndex > last)
            {
                r.state = RivalState::Done;
                log.Emit(Ev::RivalWon, r.def->id, 0.0);
            }
            continue;
        }
        if (r.state == RivalState::Roam)
        {
            r.retagTimer += dt;
            if (r.retagTimer >= retagInterval)
            {
                r.retagTimer = 0.0;
                if (graffiti.tier >= 2)
                    continue; // High rep: rivals respect your walls
                for (const TagSpotState& s : graffiti.spots)
                {
                    if (s.def->district == r.def->district && s.owner == graffiti.playerCrew &&
                        !s.def->restricted)
                    {
                        graffiti.RivalRetag(s.def->id, r.def->id, log);
                        break;
                    }
                }
            }
        }
    }
}
} // namespace Gameplay
} // namespace CyberSkate
