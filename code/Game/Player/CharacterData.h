#pragma once
#include "CharacterStats.h"
#include "EquipmentType.h"
#include <string>
#include <vector>

namespace CyberSkate
{
struct CharacterData
{
    std::string id;
    std::string name;
    std::string nickname;
    CharacterStats stats;
    bool unlocked;
    // P1-4 per-rider identity (CharacterRoster.h)
    std::string mesh;
    std::string tag;
    std::string colorPrimary;
    std::string colorSecondary;
    std::vector<EquipmentType> gear;
    std::string archetype;
};
} // namespace CyberSkate
