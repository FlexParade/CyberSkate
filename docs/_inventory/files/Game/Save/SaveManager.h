
#pragma once   #include "SaveData.h"   #include <string>     namespace CyberSkate {     class SaveManager {   public:         SaveManager();         bool SaveGame(         int slot,         SaveData data     );         bool LoadGame(         int slot,         SaveData& data     );         void DeleteSave(         int slot     );       private:         std::string saveDirectory;     };     }  
