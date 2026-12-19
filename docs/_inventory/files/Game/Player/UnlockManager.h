
#pragma once     namespace CyberSkate {     class UnlockManager {   public:         void UnlockCharacter(         int id     );         void UnlockEquipment(         int id     );         bool IsUnlocked(         int id     );       private:         int level;     };     }  
