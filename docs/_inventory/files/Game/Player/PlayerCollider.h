
#pragma once   #include "../Physics/Collider.h"     namespace CyberSkate {     class PlayerCollider {   public:         PlayerCollider();           void Update(         Vector3 position     );           Collider GetCollider();       private:         Collider capsule;     };     }  
