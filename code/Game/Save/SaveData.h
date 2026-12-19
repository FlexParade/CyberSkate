#pragma once
#include "PlayerSaveData.h"
#include "SettingsSaveData.h"
#include "CharacterUnlockData.h"
#include <string>
#include <vector>

namespace CyberSkate
{
struct SaveData
{
    std::string playerName;
    int money = 0;
    int reputation = 0;
    int currentZone = 0;
    int selectedCharacter = 0;
    std::vector<int> unlockedCharacters;
    std::vector<std::string> completedMissions;
    std::vector<std::string> capturedTerritories;
    PlayerSaveData player;
    SettingsSaveData settings;
    CharacterUnlockData characters;
};
} // namespace CyberSkate
