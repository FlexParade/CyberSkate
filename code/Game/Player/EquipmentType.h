#pragma once
// Gear classes (VISION_AND_SPECS v1.1, CHARACTER_ROSTER_SPECS.md, rigging-motion skeleton-spec
// equipmentTypeMap). Keep the first five values stable (save data / legacy callers).
namespace CyberSkate
{
enum class EquipmentType
{
    Skateboard,
    InlineSkates,
    Heelys,
    Shoes,
    Clothing,
    CyberBoard,
    Motorcycle,
    EBike,
    GrindShoes,
    Broomstaff
};

// Rigging & Motion gear-class id (skeleton-spec.json equipmentTypeMap); "" for Clothing.
inline const char* EquipmentGearClass(EquipmentType t)
{
    switch (t)
    {
    case EquipmentType::Skateboard: return "skateboard";
    case EquipmentType::InlineSkates: return "inline_skates";
    case EquipmentType::Heelys: return "grind_shoes";
    case EquipmentType::Shoes: return "grind_shoes";
    case EquipmentType::Clothing: return "";
    case EquipmentType::CyberBoard: return "cyber_board";
    case EquipmentType::Motorcycle: return "motorcycle";
    case EquipmentType::EBike: return "ebike";
    case EquipmentType::GrindShoes: return "grind_shoes";
    case EquipmentType::Broomstaff: return "broomstaff";
    }
    return "";
}
} // namespace CyberSkate
