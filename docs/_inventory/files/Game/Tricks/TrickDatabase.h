
#pragma once   #include "TrickData.h"   #include <vector>     namespace CyberSkate {     class TrickDatabase {   public:         TrickDatabase();           void LoadTricks();           TrickData GetTrick(         std::string name     );       private:         std::vector<TrickData> tricks;     };     }  
