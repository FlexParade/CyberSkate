// M4 roster / gear parity test (Technical Director).
// 12 official riders (incl. #12 Zeno) in CharacterRoster.h + CharacterDatabase, all 6 rideable gear
// classes (skateboard, inline_skates, cyber_board, motorcycle/ebike, grind_shoes, broomstaff) mapped
// to Pod 4 gear-class ids, and every rider / signature-gear GLB resolvable from the studio folders.
#include "AssetPaths.h"
#include "CharacterDatabase.h"
#include "CharacterRoster.h"
#include "EquipmentType.h"
#include <cstdio>
#include <cstring>
#include <fstream>
#include <set>
#include <string>

using namespace CyberSkate;

static int failures = 0;
static void Check(bool ok, const std::string& what)
{
    std::printf("  [%s] %s\n", ok ? "x" : " ", what.c_str());
    if (!ok)
        failures++;
}

static bool IsGlb(const std::string& rel)
{
    std::ifstream f(ResolveAssetPath(rel), std::ios::binary);
    char magic[4] = {0, 0, 0, 0};
    return f.read(magic, 4) && std::memcmp(magic, "glTF", 4) == 0;
}

int main()
{
    const char* expected[] = {"jinx", "razor", "vex",   "witch",   "kira", "volt",
                              "blaze", "talia", "chrom", "inferno", "luna", "zeno"};
    Check(RosterCount() == 12, "CharacterRoster.h has 12 riders (got " + std::to_string(RosterCount()) + ")");
    for (const char* id : expected)
    {
        const CharacterConcept* c = FindConcept(id);
        Check(c != nullptr, std::string("roster contains ") + id);
        if (!c)
            continue;
        Check(c->gearCount > 0 && c->gearCount <= 5, std::string(id) + " has 1..5 gear classes");
        Check(IsGlb(c->mesh), std::string(id) + " mesh " + c->mesh + " resolves to a GLB");
    }

    CharacterDatabase db;
    db.LoadCharacters();
    Check(db.Count() == 12, "CharacterDatabase registers 12 riders");
    CharacterData zeno = db.GetCharacter("ZENO");
    Check(zeno.name == "Zeno" && zeno.stats.power > 0.0f, "CharacterDatabase::GetCharacter(\"ZENO\") is Zeno with stats");
    CharacterData chrom = db.GetCharacter("CHROM");
    Check(chrom.stats.technique == 95.0f && chrom.stats.airControl == 98.0f, "Chrom keeps v1 stats (Tech 95, Air 98)");

    // 6 rideable gear classes (motorcycle + ebike share the Pod 4 "motorcycle/e-bike" class).
    const EquipmentType rideable[] = {EquipmentType::Skateboard, EquipmentType::InlineSkates,
                                      EquipmentType::CyberBoard, EquipmentType::Motorcycle,
                                      EquipmentType::EBike,      EquipmentType::GrindShoes,
                                      EquipmentType::Broomstaff};
    std::set<std::string> classes;
    for (EquipmentType t : rideable)
    {
        std::string g = EquipmentGearClass(t);
        Check(!g.empty(), "EquipmentType " + std::to_string((int)t) + " -> gear class '" + g + "'");
        classes.insert(g == "ebike" ? "motorcycle" : g);
    }
    Check(classes.size() == 6, "6 distinct rideable gear classes");
    Check((int)EquipmentType::Skateboard == 0 && (int)EquipmentType::Clothing == 4,
          "legacy EquipmentType values stable (save data)");

    std::set<std::string> covered;
    for (int i = 0; i < RosterCount(); i++)
        for (int g = 0; g < kRoster[i].gearCount; g++)
        {
            std::string cls = EquipmentGearClass(kRoster[i].gear[g]);
            covered.insert(cls == "ebike" ? "motorcycle" : cls);
        }
    Check(covered == classes, "every gear class is owned by at least one rider");

    // Signature gear GLBs (Pod 3 models/gear) for the classes that WebDemo/C++ attach to sockets.
    for (const char* rel : {"Assets/gear/skateboard_street.glb", "Assets/gear/board_vex_hover.glb",
                            "Assets/gear/cyberbike_chrom.glb", "Assets/gear/ebike_blaze.glb",
                            "Assets/gear/grind_shoes_talia.glb", "Assets/gear/broomstaff_witch.glb",
                            "Assets/gear/skates/inline_skates_zeno.glb", "Assets/gear/board_zeno_lightning.glb"})
        Check(IsGlb(rel), std::string("gear GLB ") + rel);

    std::printf(failures ? "roster_parity: %d failure(s)\n" : "roster_parity: PASS%.0d\n", failures);
    return failures ? 1 : 0;
}
