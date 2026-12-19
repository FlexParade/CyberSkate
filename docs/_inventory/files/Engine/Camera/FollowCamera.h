
#pragma once   #include "../Math/Vector3.h"     namespace CyberSkate {     class FollowCamera {   public:         FollowCamera();         void Follow(         Vector3 target     );         Vector3 GetPosition();       private:         Vector3 position;         Vector3 offset;     };     }  
