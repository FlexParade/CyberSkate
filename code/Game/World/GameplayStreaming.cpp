#include "GameplayStreaming.h"
#include "../AI/FactionData.h"
#include "../Gameplay/DistrictContent.h"
#include "../Gameplay/FactionSystem.h"

namespace CyberSkate
{
Vector3 DistrictOrigin(const std::string& district)
{
    // City layout (metres): districts sit ~3 cells apart along the main street axis.
    if (district == "Harbor")
        return Vector3(0.0f, 0.0f, -320.0f);
    if (district == "Industrial")
        return Vector3(320.0f, 0.0f, -320.0f);
    if (district == "Rooftops")
        return Vector3(320.0f, 0.0f, 0.0f);
    return Vector3(0.0f, 0.0f, 0.0f); // Downtown
}

static Vector3 Place(const std::string& district, const Gameplay::GVec& p)
{
    Vector3 o = DistrictOrigin(district);
    return Vector3(o.x + (float)p.x, o.y + (float)p.y, o.z + (float)p.z);
}

void GameplayStreaming::Attach(WorldStreamer& w)
{
    world = &w;
    if (w.FindPrototype("gameplay_tag_spot") >= 0)
        return;
    struct P
    {
        PropPrototype proto;
        Vector3 size;
        ColliderType type;
    };
    const P protos[] = {
        {{"gameplay_tag_spot", "", {2, 2, 2}, 1, 2.5f, false}, Vector3(3, 3, 0.5f), ColliderType::Trigger},
        {{"gameplay_paint_shop", "paint_shop", {1200, 300, 40}, 2, 3.0f, false}, Vector3(3, 3, 3),
         ColliderType::Trigger},
        {{"gameplay_checkpoint", "checkpoint_ring", {240, 60, 12}, 1, 4.0f, false}, Vector3(8, 4, 8),
         ColliderType::Trigger},
        {{"npc_rival_leader", "", {6000, 1500, 300}, 2, 1.0f, false}, Vector3(0.6f, 1.8f, 0.6f),
         ColliderType::Dynamic},
        {{"npc_rival_member", "rival_member", {4000, 1000, 200}, 2, 1.0f, false},
         Vector3(0.5f, 1.7f, 0.5f), ColliderType::Dynamic},
    };
    firstProto = (int)w.Prototypes().size();
    int ids[5];
    for (int i = 0; i < 5; i++)
    {
        ids[i] = w.AddPrototype(protos[i].proto);
        protoInfo.push_back({protos[i].size, protos[i].type});
    }
    for (const Gameplay::TagSpotDef& t : Gameplay::TagSpots())
    {
        w.AddInstance({ids[0], Place(t.district, t.pos), 0.0f, 1.0f});
        placements++;
    }
    for (const Gameplay::PaintShopDef& s : Gameplay::PaintShops())
    {
        w.AddInstance({ids[1], Place(s.district, s.pos), 0.0f, 1.0f});
        placements++;
    }
    for (const Gameplay::RouteDef& r : Gameplay::Routes())
    {
        const std::string district = r.id.rfind("HB_", 0) == 0 ? "Harbor" : "Downtown";
        for (const Gameplay::GVec& p : r.points)
        {
            w.AddInstance({ids[2], Place(district, p), 0.0f, 1.0f});
            placements++;
        }
    }
    // Rival squads (§2E): leader + 3 instanced members at each faction's patrol start.
    const char* districts[] = {"Downtown", "Harbor", "Industrial", "Rooftops"};
    for (const FactionData& f : RivalFactions())
        for (const char* d : districts)
        {
            std::vector<Gameplay::GVec> patrol = Gameplay::SquadPatrol(f.name, d);
            if (patrol.empty())
                continue;
            w.AddInstance({ids[3], Place(d, patrol[0]), 0.0f, 1.0f});
            leaders++;
            for (const Gameplay::GVec& slot : Gameplay::SquadFormation())
            {
                Gameplay::GVec p(patrol[0].x + slot.x, 0.0, patrol[0].z + slot.z);
                w.AddInstance({ids[4], Place(d, p), 0.0f, 1.0f});
                members++;
            }
            placements += SquadSize;
        }
    w.Finalize();
    w.OnChunkLoaded([this](const Chunk& chunk) {
        std::vector<Collider>& list = cells[chunk.key];
        list.clear();
        for (int index : chunk.instances)
        {
            const PropInstance& inst = world->Instances()[index];
            int local = inst.prototype - firstProto;
            if (local < 0 || local >= (int)protoInfo.size())
                continue; // TD demo furniture: colliders owned by the engine
            Collider c;
            c.SetPosition(inst.position);
            c.SetSize(protoInfo[local].size);
            c.SetType(protoInfo[local].type);
            list.push_back(c);
            created++;
        }
    });
    w.OnChunkUnloaded([this](const Chunk& chunk) {
        auto it = cells.find(chunk.key);
        if (it == cells.end())
            return;
        released += (int)it->second.size();
        cells.erase(it);
    });
}

int GameplayStreaming::ActiveColliders() const
{
    int n = 0;
    for (const auto& kv : cells)
        n += (int)kv.second.size();
    return n;
}

const std::vector<Collider>* GameplayStreaming::CollidersIn(ChunkKey key) const
{
    auto it = cells.find(key);
    return it == cells.end() ? nullptr : &it->second;
}
} // namespace CyberSkate
