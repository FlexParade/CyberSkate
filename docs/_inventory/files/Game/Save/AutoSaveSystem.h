
#pragma once   #include "SaveManager.h"     namespace CyberSkate {     class AutoSaveSystem {   public:       AutoSaveSystem();       void Bind(         SaveManager& manager,         SaveData& slotData     );       void CheckpointSave();       void MissionCompleteSave();       void ZoneChangeSave();   private:       void Store();       SaveManager* saves;       SaveData* data;   };     }  
