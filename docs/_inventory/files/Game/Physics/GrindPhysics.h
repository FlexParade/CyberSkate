
#pragma once     namespace CyberSkate {     class GrindPhysics {   public:         GrindPhysics();           void StartGrind(         float entrySpeed     );         void Update();         float GetMomentum();       private:         float momentum;     };     }  
