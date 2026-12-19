
#pragma once   #include "Asset.h"   #include <vector>     namespace CyberSkate {   class ResourceManager {   public:       ResourceManager();         void LoadAsset(         Asset asset     );         void UnloadAll();         void Update();         Asset* Find(         const std::string& id     );       private:       std::vector<Asset> assets;     };     }  
