
#pragma once     namespace CyberSkate {     class RailCollider {   public:         RailCollider();           bool DetectPlayer();           void AttachGrind();           void ReleaseGrind();       private:         bool active;     };     }  
