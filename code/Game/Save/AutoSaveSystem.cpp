#include "AutoSaveSystem.h"

namespace CyberSkate
{
AutoSaveSystem::AutoSaveSystem()
{
    saves = nullptr;
    data = nullptr;
}

void AutoSaveSystem::Bind(SaveManager& manager, SaveData& slotData)
{
    saves = &manager;
    data = &slotData;
}

void AutoSaveSystem::CheckpointSave()
{
    Store();
}

void AutoSaveSystem::MissionCompleteSave()
{
    Store();
}

void AutoSaveSystem::ZoneChangeSave()
{
    Store();
}

void AutoSaveSystem::Store()
{
    if (!saves || !data)
        return;
    saves->SaveGame(0, *data);
}
} // namespace CyberSkate
