
#pragma once   #include "TrickDatabase.h"     namespace CyberSkate {     class TrickManager {   public:         TrickManager();           void Update();           void PerformTrick(         TrickData trick     );       private:         TrickDatabase database;     };     }  
