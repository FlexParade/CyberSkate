
#pragma once     namespace CyberSkate {     class SkatePhysics {   public:         SkatePhysics();           void Push();           void Brake();           void ApplyFriction();           float GetSpeed();       private:         float speed;         float acceleration;         float friction;     };     }  
