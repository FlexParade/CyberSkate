
#pragma once     namespace CyberSkate {     class CivilianAI {   public:         void Wander();         void Panic();         void AvoidPlayer();       private:         float wanderSpeed;         float panicSpeed;     };     }  
