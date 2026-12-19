
#pragma once     namespace CyberSkate {     class PoliceAI {   public:         PoliceAI();           void DetectPlayer();         void BeginChase();         void EndChase();         void IncreaseUnits();         void IncreaseAlert();       private:         bool chasing;         float chaseLevel;     };     }  
