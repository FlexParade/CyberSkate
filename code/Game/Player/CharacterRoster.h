#pragma once
// Official 12-rider roster (docs/CHARACTER_ROSTER_SPECS.md, rigging-motion skeleton-spec.json).
// Mesh paths stay "Assets/characters/<id>.glb": Engine/Assets/AssetPaths resolves them to
// <root>/models/characters/<id>.glb. Mirrored by WebDemo/game/roster.ts.
#include "EquipmentType.h"

namespace CyberSkate
{
struct CharacterConcept
{
    const char* id;
    const char* name;
    const char* mesh;
    const char* nickname;
    const char* tag;            // signature graffiti decal id (assets/graffiti)
    const char* colorPrimary;   // palette hex
    const char* colorSecondary;
    EquipmentType gear[5];      // gear classes the rider can switch between
    int gearCount;
    const char* archetype;      // rig profile (skeleton-spec.json characters[].archetype)
};

inline const CharacterConcept kRoster[] = {
    {"chrom", "Chrom", "Assets/characters/chrom.glb", "Neon Phantom", "gfx_chrom_tag", "#8a3dff", "#3df0ff",
     {EquipmentType::InlineSkates, EquipmentType::CyberBoard, EquipmentType::Motorcycle}, 3, "hero_balanced"},
    {"talia", "Talia", "Assets/characters/talia.glb", "Storm Runner", "gfx_talia_tag", "#1f6bff", "#7d8a6a",
     {EquipmentType::InlineSkates, EquipmentType::Skateboard, EquipmentType::Motorcycle, EquipmentType::EBike,
      EquipmentType::GrindShoes},
     5, "athletic_balanced"},
    {"inferno", "Inferno", "Assets/characters/inferno.glb", "Hellfire", "gfx_inferno_tag", "#c8102e", "#ff9a1a",
     {EquipmentType::InlineSkates, EquipmentType::Skateboard, EquipmentType::Motorcycle}, 3, "athletic_armored"},
    {"witch", "Witch", "Assets/characters/witch.glb", "Hex Rider", "gfx_witch_tag", "#2ee6a0", "#8a2be2",
     {EquipmentType::Skateboard, EquipmentType::InlineSkates, EquipmentType::Broomstaff}, 3, "slender_longlegged"},
    {"blaze", "Blaze", "Assets/characters/blaze.glb", "Gold Bolt", "gfx_blaze_tag", "#f2f2f2", "#ffb81a",
     {EquipmentType::InlineSkates, EquipmentType::Skateboard, EquipmentType::EBike}, 3, "broad_power"},
    {"volt", "Volt", "Assets/characters/volt.glb", "Circuit", "gfx_volt_tag", "#0b1a3a", "#3dc8ff",
     {EquipmentType::InlineSkates, EquipmentType::Skateboard, EquipmentType::Motorcycle}, 3, "tall_lean"},
    {"kira", "Kira", "Assets/characters/kira.glb", "Gold Ribbon", "gfx_kira_tag", "#ffd23d", "#1ac8c8",
     {EquipmentType::Skateboard, EquipmentType::InlineSkates}, 2, "athletic_compact"},
    {"luna", "Luna", "Assets/characters/luna.glb", "Moonbeam", "gfx_luna_tag", "#b9a3ff", "#2a2a6e",
     {EquipmentType::InlineSkates}, 1, "petite_youthful"},
    {"vex", "Vex", "Assets/characters/vex.glb", "Glitch", "gfx_vex_tag", "#3df0ff", "#0b1430",
     {EquipmentType::CyberBoard}, 1, "lanky_masked"},
    {"razor", "Razor", "Assets/characters/razor.glb", "Red Slash", "gfx_razor_tag", "#d7262e", "#3a3a3a",
     {EquipmentType::Skateboard, EquipmentType::GrindShoes}, 2, "athletic_broad"},
    {"jinx", "Jinx", "Assets/characters/jinx.glb", "Smiley", "gfx_jinx_throwup", "#a8ff3d", "#8a2be2",
     {EquipmentType::InlineSkates}, 1, "petite_agile"},
    {"zeno", "Zeno", "Assets/characters/zeno.glb", "\xe6\x9d\xb0\xe8\xaf\xba", "zeno_tag", "#22a84c", "#c8102e",
     {EquipmentType::InlineSkates, EquipmentType::Skateboard}, 2, "muscular_athletic"},
};

inline int RosterCount()
{
    return sizeof(kRoster) / sizeof(kRoster[0]);
}

inline const CharacterConcept* FindConcept(const char* id)
{
    for (const CharacterConcept& c : kRoster)
    {
        const char* a = c.id;
        const char* b = id;
        while (*a && *b && (*a == *b || *a == *b + ('a' - 'A')))
        {
            a++;
            b++;
        }
        if (*a == 0 && *b == 0)
            return &c;
    }
    return nullptr;
}
} // namespace CyberSkate
