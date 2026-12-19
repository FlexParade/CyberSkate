
#pragma once     namespace CyberSkate {     class ComboSystem {   public:         ComboSystem();           void AddTrick(         int score     );         void Reset();           int GetScore();         float GetMultiplier();       private:         int comboScore;         float multiplier;     };     }  
