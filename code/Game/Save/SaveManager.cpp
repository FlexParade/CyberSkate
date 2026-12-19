#include "SaveManager.h"
#include <filesystem>
#include <fstream>
#include <sstream>

namespace CyberSkate
{
SaveManager::SaveManager()
{
    saveDirectory = "Saves/";
}

static std::string SlotPath(const std::string& directory, int slot)
{
    return directory + "slot" + std::to_string(slot) + ".sav";
}

bool SaveManager::SaveGame(int slot, SaveData data)
{
    std::error_code error;
    std::filesystem::create_directories(saveDirectory, error);
    std::ofstream file(SlotPath(saveDirectory, slot));
    if (!file)
        return false;
    file << "name=" << data.playerName << "\n";
    file << "money=" << data.money << "\n";
    file << "reputation=" << data.reputation << "\n";
    file << "zone=" << data.currentZone << "\n";
    file << "health=" << data.player.health << "\n";
    file << "stamina=" << data.player.stamina << "\n";
    file << "speed=" << data.player.speed << "\n";
    file << "style=" << data.player.stylePoints << "\n";
    for (const std::string& mission : data.completedMissions)
        file << "mission=" << mission << "\n";
    return file.good();
}

bool SaveManager::LoadGame(int slot, SaveData& data)
{
    std::ifstream file(SlotPath(saveDirectory, slot));
    if (!file)
        return false;
    data.completedMissions.clear();
    std::string line;
    while (std::getline(file, line))
    {
        auto split = line.find('=');
        if (split == std::string::npos)
            continue;
        std::string key = line.substr(0, split);
        std::string value = line.substr(split + 1);
        if (key == "name")
            data.playerName = value;
        else if (key == "money")
            data.money = std::stoi(value);
        else if (key == "reputation")
            data.reputation = std::stoi(value);
        else if (key == "zone")
            data.currentZone = std::stoi(value);
        else if (key == "health")
            data.player.health = std::stof(value);
        else if (key == "stamina")
            data.player.stamina = std::stof(value);
        else if (key == "speed")
            data.player.speed = std::stof(value);
        else if (key == "style")
            data.player.stylePoints = std::stoi(value);
        else if (key == "mission" && !value.empty())
            data.completedMissions.push_back(value);
    }
    return true;
}

void SaveManager::DeleteSave(int slot)
{
    std::error_code error;
    std::filesystem::remove(SlotPath(saveDirectory, slot), error);
}
} // namespace CyberSkate
