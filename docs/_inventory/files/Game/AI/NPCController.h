
#pragma once   #include "NPCData.h" #include "../../Engine/Math/Vector3.h"     namespace CyberSkate {     class NPCController {   public:         NPCController();           void Update(         float dt     );         void Wander();         void ReactToPlayer();           Vector3 GetPosition();       private:         Vector3 position;         NPCData data;     };     }  
